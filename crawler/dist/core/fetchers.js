import { captureNetwork, inspectLayout } from './browser-inspection.js';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdirSync } from 'node:fs';
import { LIMITS } from './types.js';
import { assertPublicTarget, isAllowedScope } from './url.js';
const BROWSER_CACHE_DIR = join(tmpdir(), 'call-a-crawl-cache');
const MAX_REDIRECTS = 10;
const HTTP_TIMEOUT_MS = 20_000;
function isHtml(contentType) {
    return !contentType || /html|xml/i.test(contentType);
}
async function readCapped(res, cap, strict) {
    if (!res.body)
        return Buffer.alloc(0);
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done)
            break;
        total += value.byteLength;
        if (total > cap) {
            chunks.push(value.subarray(0, value.byteLength - (total - cap)));
            await reader.cancel().catch(() => undefined);
            if (strict) throw new Error('Response exceeds 4 MiB raw limit');
            break;
        }
        chunks.push(value);
    }
    return Buffer.concat(chunks);
}
/** Direct HTTP fetch. Follows redirects manually with scope check and redirect chain recording. */
export async function httpFetch(url, startOrigin, userAgent, 
/** Read the body whatever the content type (used for robots.txt, which is text/plain). */
forceText = false, subdomainMode = 'apex_www', allowCrossOriginRedirect = false, externalSignal, extraHeaders, policy = {}) {
    const t0 = Date.now();
    let current = url;
    const visited = new Set();
    const redirectChain = [];
    try {
        for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
            const requestUrl = current.split('#')[0];
            if (visited.has(requestUrl))
                throw new Error('Redirect loop');
            visited.add(requestUrl);
            if (policy.origin && new URL(current).origin !== policy.origin)
                throw new Error('Redirect outside allowed origin');
            if (policy.publicOnly) await assertPublicTarget(current);
            if (externalSignal?.aborted) {
                return {
                    status: null,
                    finalUrl: current,
                    contentType: null,
                    html: null,
                    redirectChain,
                    error: 'Crawl stopped by user',
                    durationMs: Date.now() - t0,
                };
            }
            const ctl = new AbortController();
            const timer = setTimeout(() => ctl.abort(), HTTP_TIMEOUT_MS);
            const onAbort = () => ctl.abort();
            externalSignal?.addEventListener('abort', onAbort, { once: true });
            let res;
            try {
                const reqHeaders = {
                    'user-agent': userAgent,
                    accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
                    ...(new URL(current).origin === new URL(url).origin ? (extraHeaders || {}) : {}),
                };
                res = await fetch(current, {
                    redirect: 'manual',
                    signal: ctl.signal,
                    headers: reqHeaders,
                });
            if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
                const next = new URL(res.headers.get('location'), current).href;
                await res.body?.cancel().catch(() => undefined);
                redirectChain.push({ url: current, status: res.status });
                if (!allowCrossOriginRedirect && !isAllowedScope(next, startOrigin, subdomainMode)) {
                    return {
                        status: res.status,
                        finalUrl: current,
                        contentType: null,
                        html: null,
                        redirectChain,
                        crossOriginRedirect: next,
                        durationMs: Date.now() - t0,
                    };
                }
                current = next;
                continue;
            }
            const contentType = res.headers.get('content-type');
            const decode = forceText || isHtml(contentType);
            const body = decode || policy.raw ? await readCapped(res, LIMITS.maxBodyBytes, policy.raw) : null;
            const html = decode ? new TextDecoder().decode(body) : null;
            if (body === null)
                await res.body?.cancel().catch(() => undefined);
            return { status: res.status, finalUrl: current, contentType, html,
                xRobotsTag: res.headers.get('x-robots-tag'), body: policy.raw ? body : undefined, redirectChain, durationMs: Date.now() - t0 };
            } finally {
                clearTimeout(timer);
                externalSignal?.removeEventListener('abort', onAbort);
            }
        }
        return {
            status: null,
            finalUrl: current,
            contentType: null,
            html: null,
            redirectChain,
            error: 'Too many redirects',
            durationMs: Date.now() - t0,
        };
    }
    catch (e) {
        const err = e;
        const isUserAbort = externalSignal?.aborted;
        const msg = isUserAbort
            ? 'Crawl stopped by user'
            : err.name === 'AbortError'
                ? 'Request timed out'
                : err.cause?.message ?? err.message;
        return {
            status: null,
            finalUrl: current,
            contentType: null,
            html: null,
            redirectChain,
            error: msg,
            durationMs: Date.now() - t0,
        };
    }
}
/** Standard (non-stealth) Chromium via Playwright, launched lazily. */
export class PlaywrightFetcher {
    browserPromise = null;
    userAgent;
    startOrigin;
    subdomainMode;
    constructor(arg1, arg2, subdomainMode = 'apex_www') {
        if (arg1.startsWith('http://') || arg1.startsWith('https://')) {
            this.startOrigin = arg1;
            this.userAgent = arg2;
        }
        else {
            this.userAgent = arg1;
            this.startOrigin = arg2;
        }
        this.subdomainMode = subdomainMode;
    }
    launch() {
        if (!this.browserPromise) {
            try {
                mkdirSync(BROWSER_CACHE_DIR, { recursive: true });
            }
            catch { }
            this.browserPromise = import('playwright').then(({ chromium }) => chromium.launch({
                headless: true,
                env: Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('CAC_'))),
                args: [
                    '--disable-dev-shm-usage',
                    '--no-sandbox',
                    `--disk-cache-dir=${BROWSER_CACHE_DIR}`,
                    '--disk-cache-size=104857600',
                ],
            }));
            const started = this.browserPromise;
            const reset = () => { if (this.browserPromise === started) this.browserPromise = null; };
            started.then(browser => browser.once('disconnected', reset), reset);
        }
        return this.browserPromise;
    }
    async fetch(url, strategy, options, launcher = this) {
        const t0 = Date.now();
        let browser;
        try {
            browser = await launcher.launch();
        }
        catch (e) {
            return {
                status: null,
                finalUrl: url,
                contentType: null,
                html: null,
                error: `Browser unavailable: ${e.message.split('\n')[0]}. Run: npx playwright install chromium`,
                durationMs: Date.now() - t0,
                unavailable: true,
            };
        }
        const shot = options?.screenshot;
        const contextOptions = { userAgent: this.userAgent };
        if (options?.sessionState) contextOptions.storageState = options.sessionState;
        if (options?.publicOnly) contextOptions.serviceWorkers = 'block';
        if (options?.mobile) Object.assign(contextOptions, {
            viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1,
        });
        if (shot?.viewport) contextOptions.viewport = { width: shot.viewport.width, height: shot.viewport.height };
        const context = await browser.newContext(contextOptions);
        const redirectChain = [];
        try {
            if (options?.restrictedOrigin) {
                await context.routeWebSocket('**/*', socket => socket.close());
                context.on('page', p => { if (context.pages().length > 1) p.close().catch(() => {}); });
            }
            const page = await context.newPage();
            const network = options?.urls && captureNetwork(page, options.urls);
            page.on('response', (res) => {
                const s = res.status();
                if (s >= 300 && s < 400) {
                    redirectChain.push({ url: res.url(), status: s });
                }
            });
            const router = options?.publicOnly ? context : page;
            await router.route('**/*', async (route) => {
                const request = route.request();
                if (options?.restrictedOrigin && (new URL(request.url()).origin !== options.restrictedOrigin ||
                    !['GET','HEAD'].includes(request.method()))) return route.abort().catch(() => {});
                if (options?.sessionState && request.isNavigationRequest() && request.url() !== url)
                    return route.abort().catch(() => {});
                if (options?.publicOnly) {
                    try { await assertPublicTarget(route.request().url()); }
                    catch { return route.abort().catch(() => undefined); }
                }
                const type = route.request().resourceType();
                if (type === 'media' || (!shot && !options?.mobile && !options?.designSystem && !options?.wcag && (type === 'image' || type === 'font'))) {
                    route.abort().catch(() => undefined);
                }
                else if (options?.restrictedOrigin) {
                    // Do not let Chromium follow unchecked redirects from an allowed origin.
                    let res;
                    try {
                        res = await route.fetch({ maxRedirects: 0, timeout: 15000 });
                        if (res.status() >= 300 && res.status() < 400) return await route.abort();
                        await route.fulfill({ response: res });
                    } catch { await route.abort().catch(() => {}); }
                    finally { await res?.dispose().catch(() => {}); }
                } else await route.continue().catch(() => {});
            });
            const response = await page.goto(url, { waitUntil: strategy, timeout: 30_000 });
            if (strategy === 'commit') {
                await page.waitForLoadState('domcontentloaded', { timeout: 5_000 }).catch(() => undefined);
            }
            if (options?.waitForSelector) {
                await page.waitForSelector(options.waitForSelector, { timeout: 10_000 }).catch(() => undefined);
            }
            if (options?.waitForMs && options.waitForMs > 0) {
                await page.waitForTimeout(Math.min(options.waitForMs, 10_000)).catch(() => undefined);
            }
            let hydration = 'not_needed';
            const h0 = Date.now();
            const thin = await page
                .evaluate(() => (document.body?.innerText ?? '').trim().split(/\s+/).filter(Boolean).length < 30)
                .catch(() => false);
            if (thin) {
                hydration = 'hydrated';
                await page
                    .waitForFunction(() => (document.body?.innerText ?? '').trim().split(/\s+/).filter(Boolean).length >= 30, null, { timeout: 5_000 })
                    .catch(() => {
                    hydration = 'timeout';
                });
            }
            const hydrationMs = Date.now() - h0;
            const finalUrl = page.url();
            if (options?.restrictedOrigin && new URL(finalUrl).origin !== options.restrictedOrigin)
                throw Error('Page outside allowed origin');
            if (!options?.allowCrossOrigin && !isAllowedScope(finalUrl, this.startOrigin, this.subdomainMode)) {
                return {
                    status: response?.status() ?? null,
                    finalUrl: url,
                    contentType: null,
                    html: null,
                    redirectChain,
                    crossOriginRedirect: finalUrl,
                    durationMs: Date.now() - t0,
                };
            }
            const html = await page.content();
            if (Buffer.byteLength(html) > LIMITS.maxBodyBytes) throw Error('Rendered document exceeds 4 MiB');
            const inspection = await inspectLayout(page, options);
            if (network) inspection.network = await network();
            let screenshot;
            if (shot && response?.ok()) {
                const type = shot.format ?? 'png';
                const capture = { type, quality: shot.quality, timeout: 10000,
                    animations: shot.settleAnimations === false ? 'allow' : 'disabled' };
                const element = shot.selector ? page.locator('css=' + shot.selector).first() : null;
                const size = shot.clip ?? (element ? await element.boundingBox({ timeout: 5000 })
                    : shot.fullPage ? await page.evaluate(() => ({
                        width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight,
                    })) : page.viewportSize());
                if (!size || size.width * size.height > 16000000 || Math.max(size.width, size.height) > 16000)
                    throw new Error('Screenshot target unavailable or too large');
                const bytes = element ? await element.screenshot(capture)
                    : await page.screenshot({ ...capture, clip: shot.clip, fullPage: shot.fullPage ?? false });
                if (bytes.length > 8 * 1024 * 1024) throw new Error('Screenshot exceeds 8 MiB');
                screenshot = 'data:image/' + type + ';base64,' + bytes.toString('base64');
            }
            return {
                status: response?.status() ?? null,
                finalUrl,
                contentType: (await response?.headerValue('content-type')) ?? 'text/html',
                html,
                screenshot, inspection,
                redirectChain,
                durationMs: Date.now() - t0,
                hydration,
                hydrationMs,
            };
        }
        catch (e) {
            return {
                status: null,
                finalUrl: url,
                contentType: null,
                html: null,
                redirectChain,
                error: e.message.split('\n')[0] ?? 'Browser navigation failed',
                durationMs: Date.now() - t0,
            };
        }
        finally {
            await context.close().catch(() => undefined);
        }
    }
    async close() {
        if (!this.browserPromise)
            return;
        const closing = this.browserPromise;
        this.browserPromise = null;
        const b = await closing.catch(() => null);
        await b?.close().catch(() => undefined);
    }
}
