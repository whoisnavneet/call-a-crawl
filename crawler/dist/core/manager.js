import { randomUUID } from 'node:crypto';
import { runTechnicalAudit } from './auditor.js';
import { CrawlEngine } from './engine.js';
import { PlaywrightFetcher } from './fetchers.js';
import { GraphDataService } from './graph.js';
import { LIMITS, } from './types.js';
import { negotiationHeaders, scopeFilter, assertPublicTarget, isAllowedScope, normalizeUrl } from './url.js';
import { dispatchWebhook } from './scheduler.js';
export const defaultBrowserFactory = (o) => new PlaywrightFetcher(o.userAgent, new URL(o.startUrl).origin, o.subdomainMode);
function clamp(v, def, min, max) {
    const n = typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : def;
    return Math.min(max, Math.max(min, n));
}
export class CrawlManager {
    store;
    running = new Map();
    makeBrowser;
    allowPrivate;
    graph;
    constructor(store, options = {}) {
        this.store = store;
        this.makeBrowser = options.makeBrowser ?? defaultBrowserFactory;
        this.allowPrivate = options.allowPrivateNetwork ?? false;
        this.graph = new GraphDataService(store);
        store.markInterrupted();
    }
    /** Validate, persist and start a crawl. Seed URLs (same origin only) join the queue at depth 0. */
    checkBudget() {
        if (process.memoryUsage().rss >= LIMITS.memoryBudgetMb * 1024 * 1024)
            throw new Error('RAM budget reached. Wait for running jobs to finish or increase the budget.');
    }
    async start(input, seedUrls = [], useBasicAuth = false) {
        this.checkBudget();
        const startUrl = normalizeUrl(String(input.startUrl ?? '').trim());
        if (!startUrl)
            throw new Error('A valid http or https start URL is required');
        if (!this.allowPrivate)
            await assertPublicTarget(startUrl);
        const options = {
            startUrl,
            maxPages: clamp(input.maxPages, LIMITS.defaultMaxPages, 1, LIMITS.hardMaxPages),
            maxDepth: clamp(input.maxDepth, LIMITS.defaultMaxDepth, 0, LIMITS.hardMaxDepth),
            concurrency: clamp(input.concurrency, LIMITS.defaultConcurrency, 1, LIMITS.hardConcurrency),
            delayMs: clamp(input.delayMs, 0, 0, LIMITS.maxDelayMs),
            respectRobots: input.respectRobots ?? true,
            userAgent: (input.userAgent ?? '').trim().slice(0, 300) || 'Call-a-Crawl/0.9.3-beta.3 (Webline Cloud; +https://crawl.webline.cloud/)',
            subdomainMode: input.subdomainMode ?? 'apex_www',
            maxRetries: clamp(input.maxRetries ?? 2, 2, 0, 5),
            allowPrivateNetwork: this.allowPrivate,
            requestHeaders: negotiationHeaders(input.requestHeaders),
            listOnly: input.listOnly === true,
            includePattern: input.includePattern || '',
            excludePattern: input.excludePattern || '',
            reviewPages: input.reviewPages === true,
            enableExtractionQuality: Boolean(input.enableExtractionQuality),
            minJitterMs: typeof input.minJitterMs === 'number' ? Math.max(0, input.minJitterMs) : 1,
            maxJitterMs: typeof input.maxJitterMs === 'number' ? Math.max(1, input.maxJitterMs) : 100,
            name: input.name ? String(input.name).trim() : undefined,
            customRules: Array.isArray(input.customRules) ? input.customRules : undefined,
            webhookUrl: input.webhookUrl ? String(input.webhookUrl).trim() : undefined,
        };
        const allowed = scopeFilter(options);
        let authorization;
        if (useBasicAuth) {
            const origin = new URL(startUrl).origin;
            const credentials = process.env.CAC_BASIC_AUTH;
            if (!origin.startsWith('https://') || process.env.CAC_BASIC_ORIGIN !== origin
                || !credentials || !/^[^:\r\n]+:[^\r\n]+$/.test(credentials))
                throw new Error('Configure an exact HTTPS CAC_BASIC_ORIGIN and CAC_BASIC_AUTH for this site first');
            // Secrets stay out of options, saved jobs, schedules and imported bundles.
            authorization = 'Basic ' + Buffer.from(credentials).toString('base64');
            options.authenticated = true;
            options.subdomainMode = 'exact';
            options.respectRobots = true;
            options.maxRetries = 0;
            delete options.webhookUrl;
        }
        const id = randomUUID();
        this.store.createCrawl(id, options);
        this.store.enqueue(id, startUrl, 0, options.maxPages);
        let skipped = 0;
        for (const raw of seedUrls) {
            const n = normalizeUrl(raw.trim());
            if (n && allowed(n) && isAllowedScope(n, startUrl, options.subdomainMode))
                this.store.enqueue(id, n, 0, options.maxPages);
            else
                skipped++;
        }
        if (skipped)
            this.store.log(id, 'warn', `${skipped} imported URL(s) ignored (invalid or different origin)`);
        this.launch(id, authorization);
        return id;
    }
    launch(id, authorization) {
        const crawl = this.store.getCrawl(id);
        if (!crawl)
            throw new Error('Crawl not found');
        if (this.running.has(id))
            throw new Error('Crawl is already running');
        const engine = new CrawlEngine(this.store, id, crawl.options, this.makeBrowser, authorization);
        this.store.resetActive(id);
        this.store.setState(id, 'running');
        const done = engine
            .run()
            .then((state) => {
            this.store.setState(id, state);
            this.notifyWebhook(id, state, crawl.options);
        })
            .catch((e) => {
            this.store.log(id, 'error', `Crawl failed: ${e.message}`);
            this.store.setState(id, 'failed');
            this.notifyWebhook(id, 'failed', crawl.options, e.message);
        })
            .finally(() => {
            this.running.delete(id);
        });
        this.running.set(id, { engine, done });
    }
    async notifyWebhook(id, state, options, error) {
        if (options.authenticated) return;
        try {
            const raw = this.store.getSetting('webhookConfig', '');
            let config = null;
            if (raw) {
                try {
                    config = JSON.parse(raw);
                }
                catch { }
            }
            const targetUrl = options.webhookUrl || config?.url;
            if (!targetUrl)
                return;
            if (config && !config.enabled && !options.webhookUrl)
                return;
            const counters = this.store.counters(id);
            const auditSummary = this.store.getAuditSummary(id);
            const payload = {
                event: state === 'completed' ? 'crawl_completed' : 'crawl_failed',
                crawlId: id,
                startUrl: options.startUrl,
                name: options.name || options.startUrl,
                state,
                counters,
                healthScore: auditSummary?.healthScore ?? 100,
                totalFindings: auditSummary?.totalFindings ?? 0,
                error: error || null,
                timestamp: new Date().toISOString(),
            };
            await dispatchWebhook(targetUrl, payload, config?.secret);
        }
        catch { }
    }
    stop(id) {
        const r = this.running.get(id);
        if (!r)
            return false;
        r.engine.stop();
        this.store.setState(id, 'stopped');
        return true;
    }
    delete(id) {
        if (this.running.has(id)) {
            this.stop(id);
        }
        this.store.deleteCrawl(id);
    }
    async resume(id) {
        this.checkBudget();
        const crawl = this.store.getCrawl(id);
        if (!crawl)
            throw new Error('Crawl not found');
        if (crawl.state === 'running' || this.running.has(id))
            throw new Error('Crawl is already running');
        if (crawl.state === 'completed')
            throw new Error('Crawl already completed');
        if (crawl.options.authenticated) throw new Error('Start a new authenticated crawl to use the local profile');
        // Imported bundles are untrusted input: re-check the target before crawling.
        if (!this.allowPrivate)
            await assertPublicTarget(crawl.options.startUrl);
        this.launch(id);
    }
    isRunning(id) {
        return this.running.has(id);
    }
    hasRunning() {
        return this.running.size > 0;
    }
    /** Resolves when the crawl's current run has finished. */
    async waitFor(id) {
        await this.running.get(id)?.done;
    }
    async stopAll() {
        for (const id of this.running.keys())
            this.stop(id);
        await Promise.all([...this.running.values()].map((r) => r.done));
    }
    detail(id, offset = 0, limit = 500) {
        const crawl = this.store.getCrawl(id);
        if (!crawl)
            return null;
        return {
            crawl,
            counters: this.store.counters(id),
            pages: this.store.listPages(id, offset, limit),
            logs: this.store.logs(id, 200),
        };
    }
    pageDetail(id, url) {
        return this.store.getPageDetail(id, url);
    }
    queryPages(id, opts) {
        return this.store.queryPages(id, opts);
    }
    queryAssets(id, opts) {
        return this.store.queryAssets(id, opts);
    }
    queryForms(id) {
        return this.store.queryForms(id);
    }
    assetCounters(id) {
        return this.store.assetCounters(id);
    }
    runAudit(id) {
        const findings = runTechnicalAudit(this.store, id);
        this.store.saveAuditFindings(id, findings);
        return findings;
    }
    getAuditFindings(id, filter) {
        return this.store.getAuditFindings(id, filter);
    }
    getAuditSummary(id) {
        return this.store.getAuditSummary(id);
    }
    compareAudits(baseCrawlId, targetCrawlId) {
        return this.store.compareAuditFindings(baseCrawlId, targetCrawlId);
    }
    compareCrawls(baseCrawlId, targetCrawlId) {
        return this.store.compareCrawls(baseCrawlId, targetCrawlId);
    }
    // --- Stage 7: Graph Engine Service Methods ---
    getInternalLinkGraph(id) {
        return this.graph.buildInternalLinkGraph(id);
    }
    getCrawlHierarchyTree(id) {
        return this.graph.buildHierarchyTree(id);
    }
    getOrphanReport(id) {
        return this.graph.getOrphanReport(id);
    }
    getBrokenLinkClusters(id) {
        return this.graph.getBrokenLinkClusters(id);
    }
    compareGraphs(baseCrawlId, targetCrawlId) {
        return this.graph.compareGraphs(baseCrawlId, targetCrawlId);
    }
    exportDatabase() {
        return this.store.exportDatabase();
    }
    importDatabase(buffer) {
        if (this.running.size > 0) {
            throw new Error('Cannot import database while a crawl is actively running. Stop active crawls first.');
        }
        this.store.importDatabase(buffer);
    }
}
