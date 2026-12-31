import { sessionFor } from './core/form-session.js';
import { profiles, report, networkReport, clusters, dashboard } from './core/insights.js';
import { saveProfile } from './core/insights.js';
import { BrowserPool } from './core/browser-pool.js';
import { externalObservations, comparePages, history, searchPages } from './core/research.js';
import { Captures, screenshotBatch } from './core/screenshots.js';
import { segmentsCsv } from './core/segments.js';
import { Readable } from 'node:stream';
import { archive, assetBatch } from './core/asset-archive.js';
import { uploadAsset } from './core/asset-db.js';
import { assetRow, downloadAsset } from './core/download.js';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import Fastify from 'fastify';
import { testDbConnection, generateExternalSqlDump, syncToExternalDb, DEFAULT_DB_CONFIG, } from './core/db-connector.js';
import { exportCrawl, importBundle, parseUrlList } from './core/exporters.js';
import { generateHtmlReport, generatePdfReport } from './core/report.js';
import { scrapeUrl, mapWebsite } from './core/scraper.js';
import { LIMITS } from './core/types.js';
import { calculateNextRun, dispatchWebhook, CrawlSchedulerRunner, trackScheduleRun } from './core/scheduler.js';
const INDEX_PATH = new URL('../public/index.html', import.meta.url);
const FORMATS = [
    'json',
    'csv',
    'jsonl',
    'wcrawl',
    'markdown',
    'xlsx',
    'full-xlsx',
    'assets-csv',
    'assets-xlsx',
    'audit-csv',
    'audit-xlsx',
    'graphml',
    'gexf',
    'cytoscape',
    'pdf',
];
export function buildServer(manager, port = 3001, options = {}) {
    const app = Fastify({ logger: false, bodyLimit: 200 * 1024 * 1024 });
    // Dynamic host allow-list & configuration
    let dynamicAllowAll = options.allowAllHosts || process.env.ALLOW_ALL_HOSTS === '1' || process.env.ALLOW_ALL_HOSTS === 'true';
    let allowedHostsMode = manager.store.getSetting('allowedHostsMode', dynamicAllowAll ? 'all' : 'localhost');
    let customAllowedHosts = manager.store.getSetting('customAllowedHosts', '');
    const savedBudget = parseInt(manager.store.getSetting('memoryBudgetMb', ''), 10);
    if (savedBudget >= 512 && savedBudget <= 16384) {
        LIMITS.memoryBudgetMb = savedBudget;
    }
    // Guard against DNS-rebinding while flexibly supporting localhost, LAN (0.0.0.0), and custom domains
    const isAllowedHost = (rawHost) => {
        if (dynamicAllowAll || allowedHostsMode === 'all') {
            return true;
        }
        const host = rawHost.toLowerCase().trim().replace(/:\d+$/, ''); // strip port
        if (host === '127.0.0.1' || host === 'localhost')
            return true;
        // Local area network IP addresses (192.168.x.x, 10.x.x.x, 172.16-31.x.x)
        if (allowedHostsMode === 'lan' || allowedHostsMode === '0.0.0.0') {
            if (/^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/.test(host))
                return true;
        }
        // Cloudflare Tunnels (*.trycloudflare.com, *.cfargotunnel.com) & ngrok when mode permits
        if (allowedHostsMode === 'tunnels' || allowedHostsMode === 'all') {
            if (host.endsWith('.trycloudflare.com') || host.endsWith('.cfargotunnel.com'))
                return true;
            if (host.endsWith('.ngrok-free.app') || host.endsWith('.ngrok.io') || host.endsWith('.loca.lt') || host.endsWith('.pinggy.link')) {
                return true;
            }
        }
        // Custom allowed host overrides
        const envHosts = (process.env.ALLOWED_HOSTS ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
        const dbHosts = customAllowedHosts.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
        const customList = [...envHosts, ...dbHosts, ...(options.allowedHosts ?? []).map(s => s.toLowerCase())];
        if (customList.includes(host))
            return true;
        return false;
    };
    app.addHook('onRequest', async (req, reply) => {
        const hostHeader = String(req.headers.host ?? '');
        const origin = req.headers.origin;
        if (origin && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
            try { if (new URL(origin).host !== hostHeader) throw new Error(); }
            catch { return reply.code(403).send({ error: 'Cross-origin request denied' }); }
        }
        if (req.headers['sec-fetch-site'] === 'cross-site' && req.url.startsWith('/api/')) return reply.code(403).send({ error: 'Cross-site API request denied' });
        // Team requests have passed exact host and session checks in the gateway.
        if (options.team) {
            const route = req.routeOptions.url || '';
            const own = ['/api/admin/system', '/api/admin/crawls/:id', '/api/admin/clear-history'];
            const settings = ['/api/admin/db/config','/api/admin/db/test','/api/admin/db/sync',
                '/api/admin/db/export-sql','/api/admin/webhooks','/api/admin/webhooks/test'];
            if (route.startsWith('/api/admin/') && !own.includes(route) &&
                !(options.admin && settings.includes(route)))
                return reply.code(403).send({ error: 'Unavailable in this team workspace.' });
            return;
        }
        if (!isAllowedHost(hostHeader)) {
            return reply.code(403).send({
                error: `Forbidden host: "${hostHeader}". Host restriction is set to "${allowedHostsMode}". Update host permissions in Admin Console or set ALLOW_ALL_HOSTS=1.`,
            });
        }
    });
    app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_req, body, done) => {
        done(null, body);
    });
    app.addContentTypeParser('text/plain', { parseAs: 'string' }, (_req, body, done) => {
        done(null, body);
    });
    app.get('/', async (_req, reply) => {
        let html = readFileSync(INDEX_PATH, 'utf8');
        if (options.team) {
            html = html.replace('<body>', '<body class="team ' + (options.admin ? 'owner' : 'member') + '">')
                .replace('<!-- team account -->', '<a class="btn" href="/account">' +
                    (options.admin ? 'Manage team' : 'My account') + ' · Sign out</a>');
        }
        return reply.type('text/html; charset=utf-8').send(html);
    });
    app.get('/api/health', async () => ({ ok: true, version: '0.9.3-beta.3', product: 'Call-a-Crawl by Webline Cloud', author: 'Created by Navneet Kumar (https://whoisnavneet.com)' }));
    const browserPool = new BrowserPool();
    const captures = new Captures();
    app.addHook('onClose', async () => { captures.close(); await browserPool.close(); });
    app.get('/api/captures/:key', async (req,reply) => {
        const image = captures.get(req.params.key);
        if (!image) return reply.code(404).send({ error:'Capture expired or unavailable' });
        return reply.type(image.type).header('Cache-Control','private, no-store').send(image.bytes);
    });
    app.post('/api/crawls/:id/screenshots', { bodyLimit: 4096 }, async (req,reply) => {
        if (req.headers['x-call-a-crawl'] !== 'download') return reply.code(400).send({error:'Use the download header'});
        try {
            const { files } = screenshotBatch(manager.store.db,req.params.id,req.body ?? {},browserPool);
            return reply.type('application/zip').header('Cache-Control','no-store')
                .header('Content-Disposition','attachment; filename="screenshots.zip"')
                .send(Readable.from(files,{ objectMode:false }));
        } catch (err) { return reply.code(400).send({error:err.message}); }
    });
    for (const [route, action] of Object.entries({ search:searchPages, changes:comparePages, external:externalObservations, history })) {
        app.post('/api/crawls/:id/'+route, { bodyLimit:16384 }, async (req,reply) => {
            if (!manager.store.getCrawl(req.params.id)) return reply.code(404).send({error:'Unknown crawl'});
            try { return action(manager.store.db,req.params.id,req.body ?? {}); }
            catch (err) { return reply.code(400).send({error:err.message}); }
        });
    }
    // --- Call-a-Crawl Instant Scrape & Domain Map Endpoints ---
    app.post('/api/scrape', { bodyLimit: 128 * 1024 }, async (req, reply) => {
        const body = (req.body ?? {});
        if (!body.url)
            return reply.code(400).send({ success: false, error: 'url is required' });
        for (const key of ['profileId', 'cookies', 'headers', 'storageState', 'rawCookies', 'password']) delete body[key];
        try {
            const ttl = body.captureMinutes;
            if (ttl !== undefined && (!Number.isInteger(ttl) || ttl < 1 || ttl > 1440))
                return reply.code(400).send({error:'Use 1–1440 minutes'});
            let state;
            if (body.useFormSession) {
                if (options.team || !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.ip) ||
                    !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host) ||
                    req.headers['content-type']?.split(';')[0] !== 'application/json' ||
                    req.headers['x-cac-session'] !== 'use' || body.captureMinutes)
                    return reply.code(403).send({error:'Session requires local personal mode, explicit header and no stored captures'});
                try { state = sessionFor(body.url); }
                catch { return reply.code(403).send({error:'Check the approved form session URL, file access and age'}); }
            }
            const res = await scrapeUrl(body, state ? new URL(body.url).origin : undefined, browserPool,state);
            if (ttl && res.data?.screenshot) res.data.capture = captures.keep(res.data.screenshot, ttl);
            reply.header('Cache-Control','private, no-store');
            if (!res.success)
                return reply.code(422).send(res);
            return res;
        }
        catch (e) {
            return reply.code(500).send({ success: false, error: e.message });
        }
    });
    app.post('/api/map', async (req, reply) => {
        const body = (req.body ?? {});
        if (!body.url)
            return reply.code(400).send({ success: false, error: 'url is required', links: [] });
        try {
            const res = await mapWebsite(body);
            if (!res.success)
                return reply.code(422).send(res);
            return res;
        }
        catch (e) {
            return reply.code(500).send({ success: false, error: e.message, links: [] });
        }
    });
    app.get('/api/crawls', async () => ({
        crawls: manager.store.listCrawls().map((c) => {
            const counters = manager.store.counters(c.id);
            let auditSummary = { healthScore: 100, totalFindings: 0 };
            try {
                const s = manager.store.getAuditSummary(c.id);
                auditSummary = { healthScore: s.healthScore, totalFindings: s.totalFindings };
            }
            catch { }
            let assetCounters = { totalImages: 0, missingAlt: 0, totalScripts: 0, totalStylesheets: 0, totalDocuments: 0, totalForms: 0 };
            try {
                assetCounters = manager.store.assetCounters(c.id);
            }
            catch { }
            return {
                id: c.id,
                name: c.name || c.options.name || null,
                startUrl: c.options.startUrl,
                state: c.state,
                createdAt: c.createdAt,
                startedAt: c.startedAt,
                finishedAt: c.finishedAt,
                options: c.options,
                counters,
                auditSummary,
                assetCounters,
                isRunning: manager.isRunning(c.id),
            };
        }),
    }));
    app.post('/api/crawls', async (req, reply) => {
        const body = (req.body ?? {});
        const seeds = Array.isArray(body.seedUrls) ? body.seedUrls : parseUrlList(String(body.seedUrls ?? ''));
        try {
            if (body.useBasicAuth && (options.team || !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.ip)))
                return reply.code(403).send({ error: 'Local personal mode only' });
            // Only validated fields are forwarded; allowPrivateNetwork can never come from a request.
            const id = await manager.start({
                startUrl: body.startUrl,
                maxPages: body.maxPages,
                maxDepth: body.maxDepth,
                concurrency: body.concurrency,
                delayMs: body.delayMs,
                respectRobots: body.respectRobots,
                userAgent: body.userAgent,
                subdomainMode: body.subdomainMode,
                maxRetries: body.maxRetries,
                minJitterMs: body.minJitterMs,
                maxJitterMs: body.maxJitterMs,
                name: body.name,
                reviewPages: body.reviewPages === true,
                enableExtractionQuality: body.enableExtractionQuality,
                requestHeaders: body.requestHeaders,
                listOnly: body.listOnly, includePattern: body.includePattern, excludePattern: body.excludePattern,
                customRules: Array.isArray(body.customRules) ? body.customRules : undefined,
                webhookUrl: typeof body.webhookUrl === 'string' ? body.webhookUrl.trim() : undefined,
            }, seeds, body.useBasicAuth === true);
            return reply.code(201).send({ id });
        }
        catch (e) {
            return reply.code(400).send({ error: e.message });
        }
    });
    // Stored in the current account's settings. Never copy a whole crawl or request.
    const presetKey = 'crawlProfiles.v1';
    const presets = () => JSON.parse(manager.store.getSetting(presetKey,'[]'));
    app.get('/api/crawl-profiles', async () => ({profiles:presets()}));
    app.post('/api/crawl-profiles',{bodyLimit:16384},async(req,reply)=>{
        const { name, settings, rules, remove } = req.body || {};
        if (typeof name !== 'string' || !name.trim() || name.length > 60)
            return reply.code(400).send({error:'Choose a profile name of up to 60 characters.'});
        const profiles = presets().filter(p=>p.name!==name);
        if (remove !== true) {
            if (profiles.length >= 30 || !Array.isArray(rules) || rules.length > 30)
                return reply.code(400).send({error:'Use up to 30 profiles and 30 rules per profile.'});
            const fields = ['maxPages','maxDepth','concurrency','delayMs','minJitterMs','maxJitterMs','robots',
                'subdomainMode','maxRetries','review-pages','enableExtractionQuality','list-only','include-pattern',
                'exclude-pattern','crawl-agent','crawl-language'];
            const pick = (record,keys) => Object.fromEntries(keys.filter(k=>['string','boolean'].includes(typeof record?.[k]))
                .map(k=>[k,record[k]]));
            profiles.push({name, settings:pick(settings,fields),
                rules:rules.map(rule=>pick(rule,['name','selector','type','attribute','regex']))});
        }
        manager.store.setSetting(presetKey,JSON.stringify(profiles));
        return { profiles };
    });
    app.get('/api/segment-profiles',async()=>({profiles:profiles(manager.store.db)}));
    app.post('/api/segment-profiles',{bodyLimit:4096},async(req,reply)=>{
        try { return saveProfile(manager.store.db,req.body); }
        catch { return reply.code(400).send({error:'Check profile name, depth range, status and RE2 pattern'}); }
    });
    app.delete('/api/segment-profiles/:name',async(req,reply)=>{
        if (!profiles(manager.store.db).some(p=>p.name===req.params.name)) return reply.code(404).send({error:'Profile not found'});
        manager.store.db.prepare('DELETE FROM segment_profiles WHERE name=?').run(req.params.name);
        return {ok:true};
    });
    for (const [key,run] of Object.entries({clusters,traffic:networkReport,dashboard})) {
        app.post('/api/crawls/:id/'+key,{bodyLimit:4096},async(req,reply)=>{
            if (!manager.store.getCrawl(req.params.id)) return reply.code(404).send({error:'Unknown crawl'});
            try { return run(manager.store.db,req.params.id,req.body??{}); }
            catch { return reply.code(400).send({error:'Check report filters and crawl settings'}); }
        });
    }
    app.get('/api/crawls/:id/segments', async (req, reply) => {
        const { id } = req.params;
        if (!manager.store.getCrawl(id)) return reply.code(404).send({ error: 'Unknown crawl' });
        const { group, search, format = 'json' } = req.query;
        if (!['json', 'csv'].includes(format)) return reply.code(400).send({ error: 'Use json or csv' });
        try {
            const segments = report(manager.store.db,id,req.query);
            if (format === 'json') return { segments };
            return reply.type('text/csv; charset=utf-8')
                .header('content-disposition', 'attachment; filename="crawl-segments.csv"').send(segmentsCsv(segments));
        } catch { return reply.code(400).send({ error: 'Invalid segment request' }); }
    });
    app.get('/api/crawls/:id/redirects', async (req, reply) => {
        const { id } = req.params;
        if (!manager.store.getCrawl(id))
            return reply.code(404).send({ error: 'Crawl not found' });
        return { redirects: manager.store.listRedirectChains(id) };
    });
    app.get('/api/crawls/:id/duplicates', async (req, reply) => {
        const { id } = req.params;
        if (!manager.store.getCrawl(id))
            return reply.code(404).send({ error: 'Crawl not found' });
        return { duplicates: manager.store.findDuplicates(id) };
    });
    const handlePageDetail = async (req, reply) => {
        const { id } = req.params;
        const { url } = req.query;
        if (!url)
            return reply.code(400).send({ error: 'url query parameter is required' });
        const detail = manager.pageDetail(id, url);
        if (!detail)
            return reply.code(404).send({ error: 'Page not found in this crawl' });
        return detail;
    };
    app.get('/api/crawls/:id/page-detail', handlePageDetail);
    app.get('/api/crawls/:id/page', handlePageDetail);
    app.get('/api/crawls/:id', async (req, reply) => {
        const { id } = req.params;
        const q = req.query;
        const crawl = manager.store.getCrawl(id);
        if (!crawl)
            return reply.code(404).send({ error: 'Crawl not found' });
        const queryResult = manager.queryPages(id, {
            search: q.search,
            statusCategory: q.statusCategory,
            statusCode: q.statusCode ? Number(q.statusCode) : undefined,
            outcome: q.outcome,
            fetchMethod: q.method,
            depth: q.depth !== undefined && q.depth !== 'all' ? Number(q.depth) : undefined,
            minDepth: q.minDepth ? Number(q.minDepth) : undefined,
            sortBy: q.sortBy,
            sortOrder: q.sortOrder,
            offset: Math.max(Number(q.offset) || 0, 0),
            limit: Math.min(Math.max(Number(q.limit) || 500, 1), 5000),
        });
        return {
            crawl,
            counters: manager.store.counters(id),
            assetCounters: manager.assetCounters(id),
            pages: q.view === 'table' ? queryResult.pages.map(p => ({
                url:p.url, statusCode:p.statusCode, outcome:p.outcome, depth:p.depth, fetchMethod:p.fetchMethod,
                fallbackReason:p.fallbackReason, title:p.title, wordCount:p.wordCount, internalLinks:p.internalLinks,
                externalLinks:p.externalLinks, durationMs:p.durationMs
            })) : queryResult.pages,
            total: queryResult.total,
            filtered: queryResult.filtered,
            logs: manager.store.logs(id, 200),
        };
    });
    app.post('/api/crawls/:id/assets/download-all', async (req, reply) => {
        if (req.headers['x-call-a-crawl'] !== 'download' || req.body != null)
            return reply.code(400).send({ error: 'Use the download header and no request body' });
        const batch = assetBatch(manager.store.db, req.params.id);
        if (batch.error) return reply.code(batch.status).send({ error: batch.error });
        return reply.type('application/zip')
            .header('Cache-Control', 'no-store')
            .header('Content-Disposition', 'attachment; filename="crawl-assets.zip"')
            .send(Readable.from(archive(batch), { objectMode: false }));
    });

    async function transferAsset(req, reply, mode) {
        const { id, assetId } = req.params;
        if (req.headers['x-call-a-crawl'] !== 'download' || !/^[1-9][0-9]{0,14}$/.test(assetId))
            return reply.code(400).send({ error: 'Invalid download request' });
        if (!['download', 'upload', 'both'].includes(mode))
            return reply.code(400).send({ error: 'Unknown asset action' });
        const row = assetRow(manager.store.db, id, Number(assetId));
        if (!row) return reply.code(404).send({ error: 'Unknown asset' });
        try {
            const file = await downloadAsset(row);
            if (mode !== 'download') {
                try {
                    const config = JSON.parse(manager.store.getSetting('externalDbConfig', '{}'));
                    if (!config.fileUploads) throw new Error('Disabled');
                    const stored = await uploadAsset(config, id, row, file);
                    if (mode === 'upload') return { ok: true, ...stored };
                    reply.header('X-Asset-Upload', 'saved');
                } catch {
                    if (mode === 'upload') return reply.code(502).send({ error: 'Upload unconfirmed. Check saved database settings, TLS and write permissions.' });
                    reply.header('X-Asset-Upload', 'failed');
                }
            }
            return reply.header('Content-Disposition', 'attachment; filename="' + file.name + '"')
                .header('X-Content-Type-Options', 'nosniff').header('Cache-Control', 'no-store')
                .type('application/octet-stream').send(file.body);
        } catch {
            return reply.code(422).send({ error: 'Download failed. Use a direct public HTTPS file up to 25 MiB.' });
        }
    }
    app.post('/api/crawls/:id/assets/:assetId/download', (req, reply) =>
        transferAsset(req, reply, req.headers['x-asset-action'] ?? 'download'));
    app.post('/api/crawls/:id/assets/:assetId/transfer', async (req, reply) => {
        if (!req.body || Object.keys(req.body).length !== 1 || !Object.hasOwn(req.body, 'action'))
            return reply.code(400).send({ error: 'Supply only action (download, upload or both)' });
        return transferAsset(req, reply, req.body.action);
    });
    app.get('/api/crawls/:id/assets', async (req, reply) => {
        const { id } = req.params;
        const q = req.query;
        if (!manager.store.getCrawl(id))
            return reply.code(404).send({ error: 'Crawl not found' });
        const isInternal = q.isInternal !== undefined ? q.isInternal === 'true' : undefined;
        const missingAltOnly = q.missingAltOnly === 'true';
        const res = manager.queryAssets(id, {
            type: q.type,
            isInternal,
            missingAltOnly,
            search: q.search,
            offset: Math.max(Number(q.offset) || 0, 0),
            limit: Math.min(Math.max(Number(q.limit) || 500, 1), 5000),
        });
        return {
            ...res,
            counters: manager.assetCounters(id),
        };
    });
    app.get('/api/crawls/:id/forms', async (req, reply) => {
        const { id } = req.params;
        if (!manager.store.getCrawl(id))
            return reply.code(404).send({ error: 'Crawl not found' });
        return { forms: manager.queryForms(id) };
    });
    // --- Technical Audit Endpoints ---
    app.get('/api/crawls/:id/audit', async (req, reply) => {
        const { id } = req.params;
        const q = req.query;
        const crawl = manager.store.getCrawl(id);
        if (!crawl)
            return reply.code(404).send({ error: 'Crawl not found' });
        const isRunning = manager.isRunning(id);
        const counters = manager.store.counters(id);
        let summary = manager.getAuditSummary(id);
        if (!summary.totalFindings && !isRunning && counters.evaluated > 0) {
            try {
                manager.runAudit(id);
                summary = manager.getAuditSummary(id);
            } catch {
                return reply.code(500).send({ error: 'Audit calculation failed' });
            }
        }
        const findings = manager.getAuditFindings(id, {
            category: q.category, severity: q.severity, issueId: q.issueId,
        }).filter(f => !q.search || [f.issueId, f.targetUrl, f.recommendation]
            .some(value => String(value).toLowerCase().includes(String(q.search).toLowerCase())));
        return {
            crawlId: id,
            summary,
            findings,
            isRunning,
            counters,
        };
    });
    app.post('/api/crawls/:id/audit', async (req, reply) => {
        const { id } = req.params;
        if (!manager.store.getCrawl(id))
            return reply.code(404).send({ error: 'Crawl not found' });
        const findings = manager.runAudit(id);
        const summary = manager.getAuditSummary(id);
        return {
            crawlId: id,
            summary,
            findings,
            isRunning: manager.isRunning(id),
        };
    });
    app.get('/api/crawls/:id/audit/compare', async (req, reply) => {
        const { id } = req.params;
        const q = req.query;
        if (!q.targetId)
            return reply.code(400).send({ error: 'targetId query parameter is required' });
        if (!manager.store.getCrawl(id))
            return reply.code(404).send({ error: `Base crawl ${id} not found` });
        if (!manager.store.getCrawl(q.targetId))
            return reply.code(404).send({ error: `Target crawl ${q.targetId} not found` });
        return manager.compareAudits(id, q.targetId);
    });
    // --- Stage 7: Reusable Graph Engine Endpoints ---
    app.get('/api/crawls/:id/graph', async (req, reply) => {
        const { id } = req.params;
        if (!manager.store.getCrawl(id))
            return reply.code(404).send({ error: 'Crawl not found' });
        const graph = manager.getInternalLinkGraph(id);
        const hierarchyTree = manager.getCrawlHierarchyTree(id);
        const orphans = manager.getOrphanReport(id);
        const brokenClusters = manager.getBrokenLinkClusters(id);
        return {
            ...graph,
            hierarchyTree: hierarchyTree.tree,
            orphans,
            brokenClusters,
            isRunning: manager.isRunning(id),
            counters: manager.store.counters(id),
        };
    });
    app.get('/api/crawls/:id/graph/tree', async (req, reply) => {
        const { id } = req.params;
        if (!manager.store.getCrawl(id))
            return reply.code(404).send({ error: 'Crawl not found' });
        return manager.getCrawlHierarchyTree(id);
    });
    app.get('/api/crawls/:id/graph/orphans', async (req, reply) => {
        const { id } = req.params;
        if (!manager.store.getCrawl(id))
            return reply.code(404).send({ error: 'Crawl not found' });
        return manager.getOrphanReport(id);
    });
    app.get('/api/crawls/:id/graph/broken-clusters', async (req, reply) => {
        const { id } = req.params;
        if (!manager.store.getCrawl(id))
            return reply.code(404).send({ error: 'Crawl not found' });
        return manager.getBrokenLinkClusters(id);
    });
    app.get('/api/crawls/:id/graph/compare', async (req, reply) => {
        const { id } = req.params;
        const q = req.query;
        if (!q.targetId)
            return reply.code(400).send({ error: 'targetId query parameter is required' });
        if (!manager.store.getCrawl(id))
            return reply.code(404).send({ error: `Base crawl ${id} not found` });
        if (!manager.store.getCrawl(q.targetId))
            return reply.code(404).send({ error: `Target crawl ${q.targetId} not found` });
        return manager.compareGraphs(id, q.targetId);
    });
    app.get('/api/crawls/:id/compare', async (req, reply) => {
        const { id } = req.params;
        const q = req.query;
        if (!q.targetId)
            return reply.code(400).send({ error: 'targetId query parameter is required' });
        if (!manager.store.getCrawl(id))
            return reply.code(404).send({ error: `Base crawl ${id} not found` });
        if (!manager.store.getCrawl(q.targetId))
            return reply.code(404).send({ error: `Target crawl ${q.targetId} not found` });
        const comparison = manager.compareCrawls(id, q.targetId);
        const graphDiff = manager.compareGraphs(id, q.targetId);
        return {
            ok: true,
            ...comparison,
            graphDiff,
        };
    });
    app.post('/api/crawls/:id/stop', async (req, reply) => {
        const { id } = req.params;
        return manager.stop(id) ? { ok: true } : reply.code(409).send({ error: 'Crawl is not running' });
    });
    app.post('/api/crawls/:id/resume', async (req, reply) => {
        const { id } = req.params;
        try {
            await manager.resume(id);
            return { ok: true };
        }
        catch (e) {
            return reply.code(409).send({ error: e.message });
        }
    });
    app.post('/api/crawls/:id/rename', async (req, reply) => {
        const { id } = req.params;
        const body = (req.body ?? {});
        const name = String(body.name ?? '').trim();
        if (!name)
            return reply.code(400).send({ error: 'name is required' });
        if (!manager.store.getCrawl(id))
            return reply.code(404).send({ error: 'Crawl not found' });
        manager.store.renameCrawl(id, name);
        return { ok: true, id, name };
    });
    app.post('/api/crawls/:id/node-label', async (req, reply) => {
        const { id } = req.params;
        const body = (req.body ?? {});
        const url = String(body.url ?? '').trim();
        const label = String(body.label ?? '').trim();
        if (!url)
            return reply.code(400).send({ error: 'url is required' });
        if (!manager.store.getCrawl(id))
            return reply.code(404).send({ error: 'Crawl not found' });
        manager.store.setPageCustomLabel(id, url, label);
        return { ok: true, id, url, label };
    });
    // --- Network Logs Endpoints ---
    app.get('/api/crawls/:id/network-logs', async (req, reply) => {
        const { id } = req.params;
        const q = req.query;
        if (!manager.store.getCrawl(id))
            return reply.code(404).send({ error: 'Crawl not found' });
        return manager.store.queryNetworkLogs(id, {
            statusCategory: q.statusCategory,
            resourceType: q.resourceType,
            search: q.search,
            offset: Number(q.offset) || 0,
            limit: Number(q.limit) || 250,
        });
    });
    app.post('/api/crawls/:id/network-logs/clear', async (req, reply) => {
        const { id } = req.params;
        if (!manager.store.getCrawl(id))
            return reply.code(404).send({ error: 'Crawl not found' });
        manager.store.clearNetworkLogs(id);
        return { ok: true, message: 'Network logs cleared.' };
    });
    app.get('/api/crawls/:id/network-logs/export', async (req, reply) => {
        const { id } = req.params;
        const format = String(req.query.format ?? 'har').toLowerCase();
        if (!manager.store.getCrawl(id))
            return reply.code(404).send({ error: 'Crawl not found' });
        if (format === 'har') {
            const har = manager.store.exportNetworkLogsHar(id);
            return reply
                .header('content-disposition', `attachment; filename="crawl-${id.slice(0, 8)}-network.har"`)
                .type('application/json')
                .send(JSON.stringify(har, null, 2));
        }
        else if (format === 'csv') {
            const csv = manager.store.exportNetworkLogsCsv(id);
            return reply
                .header('content-disposition', `attachment; filename="crawl-${id.slice(0, 8)}-network.csv"`)
                .type('text/csv')
                .send(csv);
        }
        else {
            const logs = manager.store.queryNetworkLogs(id, { limit: 5000 });
            return reply
                .header('content-disposition', `attachment; filename="crawl-${id.slice(0, 8)}-network.json"`)
                .type('application/json')
                .send(JSON.stringify(logs, null, 2));
        }
    });
    app.get('/api/crawls/:id/export', async (req, reply) => {
        const { id } = req.params;
        const format = String(req.query.format ?? 'json');
        if (!FORMATS.includes(format))
            return reply.code(400).send({ error: `format must be one of ${FORMATS.join(', ')}` });
        if (!manager.store.getCrawl(id))
            return reply.code(404).send({ error: 'Crawl not found' });
        if (format === 'pdf') {
            try {
                const pdfBuf = await generatePdfReport(manager.store, id, req.query);
                return reply
                    .header('content-disposition', `attachment; filename="crawl-${id.slice(0, 8)}-report.pdf"`)
                    .type('application/pdf')
                    .send(pdfBuf);
            }
            catch (e) {
                return reply.code(500).send({ error: `Failed to generate PDF: ${e.message}` });
            }
        }
        const out = exportCrawl(manager.store, id, format, true);
        return reply
            .header('content-disposition', `attachment; filename="crawl-${id.slice(0, 8)}.${out.extension}"`)
            .type(out.contentType)
            .send(out.body?.[Symbol.asyncIterator] ? Readable.from(out.body) : out.body);
    });
    app.get('/api/crawls/:id/report', async (req, reply) => {
        const { id } = req.params;
        if (!manager.store.getCrawl(id))
            return reply.code(404).send({ error: 'Crawl not found' });
        const html = generateHtmlReport(manager.store, id, req.query);
        return reply.type('text/html; charset=utf-8').send(html);
    });
    app.post('/api/import/bundle', async (req, reply) => {
        if (!Buffer.isBuffer(req.body))
            return reply.code(415).send({ error: 'Send the .wcrawl file as application/octet-stream' });
        try {
            return reply.code(201).send({ id: importBundle(manager.store, req.body) });
        }
        catch (e) {
            return reply.code(400).send({ error: e.message });
        }
    });
    // --- Admin Panel API ---
    app.get('/api/admin/system', async () => {
        const mem = process.memoryUsage();
        const stats = manager.store.getStorageStats();
        const crawls = manager.store.listCrawls(100).map((c) => ({
            id: c.id,
            startUrl: c.options.startUrl,
            state: c.state,
            createdAt: c.createdAt,
            startedAt: c.startedAt,
            finishedAt: c.finishedAt,
            options: c.options,
            counters: manager.store.counters(c.id),
            isRunning: manager.isRunning(c.id),
        }));
        return {
            version: '0.9.3-beta.3',
            nodeName: manager.store.getSetting('nodeName', os.hostname()),
            uptimeSec: Math.floor(process.uptime()),
            system: {
                platform: process.platform,
                arch: process.arch,
                nodeVersion: process.version,
                nodeName: manager.store.getSetting('nodeName', os.hostname()),
            },
            memory: {
                heapUsedMb: Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10,
                heapTotalMb: Math.round((mem.heapTotal / 1024 / 1024) * 10) / 10,
                rssMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
                budgetMb: LIMITS.memoryBudgetMb,
            },
            limits: {
                defaultMaxPages: 500,
                hardMaxPages: 10_000,
                defaultMaxDepth: 5,
                hardMaxDepth: 50,
                defaultConcurrency: 3,
                hardConcurrency: 8,
                memoryBudgetMb: LIMITS.memoryBudgetMb,
            },
            storage: stats,
            crawls,
        };
    });
    app.get('/api/admin/config', async () => {
        return {
            nodeName: manager.store.getSetting('nodeName', os.hostname()),
            allowedHostsMode,
            customAllowedHosts,
            memoryBudgetMb: LIMITS.memoryBudgetMb,
            listenHost: options.listenHost || '127.0.0.1',
            listenPort: port,
        };
    });
    app.post('/api/admin/config', async (req) => {
        const body = req.body || {};
        if (typeof body.nodeName === 'string') {
            const nodeName = body.nodeName.trim() || os.hostname();
            manager.store.setSetting('nodeName', nodeName);
        }
        if (typeof body.allowedHostsMode === 'string') {
            allowedHostsMode = body.allowedHostsMode;
            manager.store.setSetting('allowedHostsMode', allowedHostsMode);
            if (allowedHostsMode === 'all')
                dynamicAllowAll = true;
            else if (allowedHostsMode === 'localhost')
                dynamicAllowAll = false;
        }
        if (typeof body.customAllowedHosts === 'string') {
            customAllowedHosts = body.customAllowedHosts;
            manager.store.setSetting('customAllowedHosts', customAllowedHosts);
        }
        if (typeof body.memoryBudgetMb === 'number' && body.memoryBudgetMb >= 512 && body.memoryBudgetMb <= 16384) {
            LIMITS.memoryBudgetMb = body.memoryBudgetMb;
            manager.store.setSetting('memoryBudgetMb', String(body.memoryBudgetMb));
        }
        return {
            ok: true,
            config: {
                nodeName: manager.store.getSetting('nodeName', os.hostname()),
                allowedHostsMode,
                customAllowedHosts,
                memoryBudgetMb: LIMITS.memoryBudgetMb,
                listenHost: options.listenHost || '127.0.0.1',
                listenPort: port,
            },
        };
    });
    app.delete('/api/admin/crawls/:id', async (req, reply) => {
        const { id } = req.params;
        if (!manager.store.getCrawl(id))
            return reply.code(404).send({ error: 'Crawl not found' });
        manager.delete(id);
        return { ok: true, deleted: id };
    });
    app.post('/api/admin/clear-history', async () => {
        const deletedCount = manager.store.clearFinishedCrawls();
        return { ok: true, deletedCount };
    });
    app.post('/api/admin/vacuum', async () => {
        manager.store.vacuum();
        return { ok: true, storage: manager.store.getStorageStats() };
    });
    app.get('/api/admin/database/export', async (_req, reply) => {
        try {
            const buf = manager.exportDatabase();
            const dateStr = new Date().toISOString().slice(0, 10);
            return reply
                .header('content-disposition', `attachment; filename="call-a-crawl-backup-${dateStr}.db"`)
                .type('application/vnd.sqlite3')
                .send(buf);
        }
        catch (e) {
            return reply.code(500).send({ error: e.message });
        }
    });
    app.post('/api/admin/database/import', async (req, reply) => {
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
            return reply.code(400).send({ error: 'Send the SQLite .db file as application/octet-stream' });
        }
        try {
            manager.importDatabase(req.body);
            return { ok: true, message: 'Database successfully imported and restored.' };
        }
        catch (e) {
            return reply.code(400).send({ error: e.message });
        }
    });
    // --- External Database Connector Endpoints ---
    app.get('/api/admin/db/config', async () => {
        const raw = manager.store.getSetting('externalDbConfig', '');
        let config = { ...DEFAULT_DB_CONFIG };
        if (raw) {
            try {
                config = { ...config, ...JSON.parse(raw) };
            }
            catch { }
        }
        const lastSyncAt = manager.store.getSetting('externalDbLastSyncAt', '');
        const lastStatus = manager.store.getSetting('externalDbStatus', config.status || 'disconnected');
        const safePassword = config.password ? '••••••••' : '';
        return {
            config: {
                ...config,
                connectionUri: config.connectionUri ? "••••••••" : "",
                password: safePassword,
                hasPassword: Boolean(config.password),
                lastSyncAt: lastSyncAt || config.lastSyncAt,
                status: lastStatus,
            },
        };
    });
    app.post('/api/admin/db/config', async (req) => {
        const body = (req.body ?? {});
        const raw = manager.store.getSetting('externalDbConfig', '');
        let existing = { ...DEFAULT_DB_CONFIG };
        if (raw) {
            try {
                existing = { ...existing, ...JSON.parse(raw) };
            }
            catch { }
        }
        const updated = {
            ...existing,
            enabled: typeof body.enabled === 'boolean' ? body.enabled : existing.enabled,
            engine: body.engine === 'mysql' ? 'mysql' : body.engine === 'sqlite_remote' ? 'sqlite_remote' : 'postgres',
            host: typeof body.host === 'string' ? body.host.trim() : existing.host,
            port: Number(body.port) || existing.port,
            database: typeof body.database === 'string' ? body.database.trim() : existing.database,
            username: typeof body.username === 'string' ? body.username.trim() : existing.username,
            password: typeof body.password === 'string' && body.password !== '••••••••' ? body.password : existing.password,
            ssl: typeof body.ssl === 'boolean' ? body.ssl : existing.ssl,
            fileUploads: typeof body.fileUploads === 'boolean' ? body.fileUploads : Boolean(existing.fileUploads),
            connectionUri: typeof body.connectionUri === 'string' && body.connectionUri !== '••••••••' ? body.connectionUri.trim() : existing.connectionUri,
            tablePrefix: typeof body.tablePrefix === 'string' ? body.tablePrefix.trim() : existing.tablePrefix,
            autoSyncOnComplete: typeof body.autoSyncOnComplete === 'boolean' ? body.autoSyncOnComplete : existing.autoSyncOnComplete,
        };
        manager.store.setSetting('externalDbConfig', JSON.stringify(updated));
        return {
            ok: true,
            config: {
                ...updated,
                connectionUri: updated.connectionUri ? '••••••••' : '',
                password: updated.password ? '••••••••' : '',
                hasPassword: Boolean(updated.password),
            },
        };
    });
    app.post('/api/admin/db/test', async (req) => {
        const body = (req.body ?? {});
        const raw = manager.store.getSetting('externalDbConfig', '');
        let currentConfig = { ...DEFAULT_DB_CONFIG };
        if (raw) {
            try {
                currentConfig = { ...currentConfig, ...JSON.parse(raw) };
            }
            catch { }
        }
        const merged = {
            ...currentConfig,
            ...body,
            connectionUri: body.connectionUri === '••••••••' ? currentConfig.connectionUri : body.connectionUri,
            password: body.password && body.password !== '••••••••' ? body.password : currentConfig.password,
        };
        const res = await testDbConnection(merged);
        const now = new Date().toISOString();
        manager.store.setSetting('externalDbStatus', res.ok ? 'connected' : 'error');
        manager.store.setSetting('externalDbLastTestedAt', now);
        return { ...res, testedAt: now };
    });
    app.post('/api/admin/db/sync', async (req, reply) => {
        const body = (req.body ?? {});
        const raw = manager.store.getSetting('externalDbConfig', '');
        let config = { ...DEFAULT_DB_CONFIG };
        if (raw) {
            try {
                config = { ...config, ...JSON.parse(raw) };
            }
            catch { }
        }
        if (body.config) {
            config = { ...config, ...body.config,
                connectionUri: body.config.connectionUri === '••••••••' ? config.connectionUri : body.config.connectionUri };
        }
        try {
            const res = await syncToExternalDb(manager.store, config, body.crawlId);
            return res;
        }
        catch (e) {
            return reply.code(400).send({ ok: false, error: e.message });
        }
    });
    app.get('/api/admin/db/export-sql', async (req, reply) => {
        const q = req.query;
        const engine = q.engine === 'mysql' ? 'mysql' : 'postgres';
        const prefix = q.prefix || 'cac_';
        const dump = generateExternalSqlDump(manager.store, q.crawlId, engine, prefix);
        const filename = `call-a-crawl-${engine}-export-${new Date().toISOString().slice(0, 10)}.sql`;
        return reply
            .header('content-disposition', `attachment; filename="${filename}"`)
            .type('application/sql')
            .send(dump.sql);
    });
    // --- SQLite Database Manager & Snapshot Endpoints ---
    app.get('/api/admin/db/tables', async () => {
        return { tables: manager.store.getTableOverview() };
    });
    app.get('/api/admin/db/table/:name', async (req, reply) => {
        const { name } = req.params;
        const q = req.query;
        const offset = Math.max(0, parseInt(q.offset || '0', 10) || 0);
        const limit = Math.min(200, Math.max(1, parseInt(q.limit || '50', 10) || 50));
        const search = q.search || '';
        try {
            const data = manager.store.browseTable(name, offset, limit, search);
            return { table: name, offset, limit, search, ...data };
        }
        catch (err) {
            return reply.code(400).send({ error: err.message });
        }
    });
    app.post('/api/admin/db/query', async (req, reply) => {
        const body = (req.body ?? {});
        if (!body.sql) {
            return reply.code(400).send({ error: 'sql query string is required' });
        }
        try {
            const result = manager.store.executeReadOnlyQuery(body.sql);
            return result;
        }
        catch (err) {
            return reply.code(400).send({ error: err.message });
        }
    });
    app.get('/api/admin/db/snapshots', async () => {
        return { snapshots: manager.store.listSnapshots() };
    });
    app.post('/api/admin/db/snapshots', async (req, reply) => {
        try {
            const snapshot = manager.store.createSnapshot();
            return { ok: true, snapshot };
        }
        catch (err) {
            return reply.code(500).send({ ok: false, error: err.message });
        }
    });
    app.post('/api/admin/db/snapshots/restore', async (req, reply) => {
        const body = (req.body ?? {});
        if (!body.filename) {
            return reply.code(400).send({ error: 'filename is required' });
        }
        if (manager.hasRunning()) {
            return reply.code(409).send({ error: 'Cannot restore database snapshot while crawls are actively running. Stop all crawls first.' });
        }
        try {
            manager.store.restoreSnapshot(body.filename);
            return { ok: true, message: `Successfully restored snapshot ${body.filename}` };
        }
        catch (err) {
            return reply.code(400).send({ ok: false, error: err.message });
        }
    });
    // --- Stage 11: Schedules & Webhook Endpoints ---
    const scheduler = new CrawlSchedulerRunner(manager);
    scheduler.start();
    app.addHook('onClose', () => scheduler.stop());
    app.get('/api/schedules', async () => {
        return { schedules: manager.store.listSchedules() };
    });
    app.post('/api/schedules', async (req, reply) => {
        const body = (req.body ?? {});
        if (!body.name || !body.startUrl) {
            return reply.code(400).send({ error: 'name and startUrl are required' });
        }
        const id = body.id || randomUUID();
        const now = new Date();
        const cronExpr = body.cronExpression || 'daily';
        let nextRunAt;
        try { nextRunAt = calculateNextRun(cronExpr, now); } catch (e) { return reply.code(400).send({error: e.message}); }
        const schedule = {
            id,
            name: body.name.trim(),
            startUrl: body.startUrl.trim(),
            cronExpression: cronExpr,
            options: body.options || {
                startUrl: body.startUrl.trim(),
                maxPages: 500,
                maxDepth: 5,
                concurrency: 3,
                delayMs: 100,
                respectRobots: true,
                userAgent: 'Call-a-Crawl/0.9.3-beta.3',
                subdomainMode: 'apex_www',
                maxRetries: 2,
                allowPrivateNetwork: false,
            },
            enabled: body.enabled !== false,
            lastRunAt: body.lastRunAt,
            nextRunAt,
            lastCrawlId: body.lastCrawlId,
            lastStatus: body.lastStatus,
            createdAt: body.createdAt || now.toISOString(),
            updatedAt: now.toISOString(),
        };
        manager.store.saveSchedule(schedule);
        return { ok: true, schedule };
    });
    app.delete('/api/schedules/:id', async (req) => {
        const { id } = req.params;
        manager.store.deleteSchedule(id);
        return { ok: true };
    });
    app.post('/api/schedules/:id/run', async (req, reply) => {
        const { id } = req.params;
        const s = manager.store.getSchedule(id);
        if (!s)
            return reply.code(404).send({ error: 'Schedule not found' });
        if (s.lastCrawlId && manager.isRunning(s.lastCrawlId)) return reply.code(409).send({error: 'Schedule already running'});
        const crawlId = await manager.start({
            ...s.options,
            startUrl: s.startUrl,
            name: `${s.name} [⚡ Manual Trigger]`,
        });
        manager.store.updateScheduleRun(id, new Date().toISOString(), s.nextRunAt || calculateNextRun(s.cronExpression), crawlId, 'running');
        trackScheduleRun(manager, id, crawlId);
        return { ok: true, crawlId };
    });
    app.get('/api/admin/webhooks', async () => {
        const raw = manager.store.getSetting('webhookConfig', '');
        let config = { url: '', enabled: false, events: ['crawl_completed', 'crawl_failed'] };
        if (raw) {
            try {
                config = { ...config, ...JSON.parse(raw) };
            }
            catch { }
        }
        return { config };
    });
    app.post('/api/admin/webhooks', async (req) => {
        const body = (req.body ?? {});
        const raw = manager.store.getSetting('webhookConfig', '');
        let existing = { url: '', enabled: false, events: ['crawl_completed', 'crawl_failed'] };
        if (raw) {
            try {
                existing = { ...existing, ...JSON.parse(raw) };
            }
            catch { }
        }
        const updated = { ...existing, ...body };
        manager.store.setSetting('webhookConfig', JSON.stringify(updated));
        return { ok: true, config: updated };
    });
    app.post('/api/admin/webhooks/test', async (req, reply) => {
        const body = (req.body ?? {});
        if (!body.url)
            return reply.code(400).send({ error: 'url is required' });
        const testPayload = {
            event: 'test_ping',
            message: 'Call-a-Crawl by Webline Cloud · Created by Navneet Kumar (https://whoisnavneet.com) — Webhook test',
            timestamp: new Date().toISOString(),
            system: {
                node: os.hostname(),
                version: '0.9.3-beta.3',
            },
        };
        const result = await dispatchWebhook(body.url, testPayload, body.secret);
        return result;
    });
    return app;
}
