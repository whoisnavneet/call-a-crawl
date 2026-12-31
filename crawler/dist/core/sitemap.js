import { gunzipSync } from 'node:zlib';
import * as cheerio from 'cheerio';
import { normalizeUrl, sameOrigin } from './url.js';
const SITEMAP_TIMEOUT_MS = 15_000;
const MAX_SITEMAP_DEPTH = 3;
const MAX_SITEMAP_URLS = 50_000;
/**
 * Fetch and parse an XML sitemap or sitemap index.
 * Follows nested sitemap indexes recursively up to MAX_SITEMAP_DEPTH.
 */
export async function fetchAndParseSitemap(sitemapUrl, startOrigin, userAgent, depth = 0, visited = new Set(), options = {}) {
    if (depth > MAX_SITEMAP_DEPTH || visited.size >= 32 || options.signal?.aborted || !sameOrigin(sitemapUrl, startOrigin))
        return [];
    if (visited.has(sitemapUrl))
        return [];
    visited.add(sitemapUrl);
    const urls = [];
    try {
        const timeout = AbortSignal.timeout(SITEMAP_TIMEOUT_MS);
        const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
        const res = await fetch(sitemapUrl, {
            signal, redirect: 'manual',
            headers: { 'user-agent': userAgent, accept: 'application/xml,text/xml,*/*' },
        });
        if (!res.ok) {
            await res.body?.cancel();
            const next = normalizeUrl(res.headers.get('location') || '', sitemapUrl);
            if (res.status >= 300 && res.status < 400 && next && sameOrigin(next, startOrigin))
                return fetchAndParseSitemap(next, startOrigin, userAgent, depth, visited, options);
            if (res.status !== 404) options.warn?.('HTTP ' + res.status);
            return [];
        }
        const chunks = [];
        const maxBytes = 8 * 1024 * 1024;
        let bytes = 0;
        for await (const chunk of res.body) {
            bytes += chunk.length;
            if (bytes > maxBytes) throw Error('Sitemap too large');
            chunks.push(chunk);
        }
        const buf = Buffer.concat(chunks);
        const text = (buf[0] === 31 && buf[1] === 139
            ? gunzipSync(buf, { maxOutputLength: maxBytes }) : buf).toString('utf8');
        const $ = cheerio.load(text, { xmlMode: true });
        if (!$('urlset, sitemapindex').length || !$('url > loc, sitemap > loc').length) {
            options.warn?.('Missing sitemap root or entries');
            return [];
        }
        if ($('url, sitemap').length !== $('url > loc, sitemap > loc').length)
            options.warn?.('Check missing or repeated loc elements');
        // 1. Check for sitemap index (<sitemapindex><sitemap><loc>...</loc></sitemap></sitemapindex>)
        const nestedSitemaps = [];
        $('sitemapindex > sitemap > loc, sitemap > loc').each((_, el) => {
            const loc = $(el).text().trim();
            const n = normalizeUrl(loc);
            if (!n || !sameOrigin(n, startOrigin)) options.warn?.('Invalid or out-of-scope location');
            if (n && sameOrigin(n, startOrigin) && !visited.has(n)) {
                nestedSitemaps.push(n);
            }
        });
        if (nestedSitemaps.length > 0) {
            for (const nested of nestedSitemaps) {
                if (urls.length >= MAX_SITEMAP_URLS || visited.size >= 32 || options.signal?.aborted)
                    break;
                const subUrls = await fetchAndParseSitemap(nested, startOrigin, userAgent, depth + 1, visited, options);
                for (const u of subUrls) {
                    if (urls.length < MAX_SITEMAP_URLS)
                        urls.push(u);
                }
            }
            return urls;
        }
        // 2. Standard sitemap (<urlset><url><loc>...</loc></url></urlset>)
        $('urlset > url > loc, url > loc').each((_, el) => {
            const loc = $(el).text().trim();
            const n = normalizeUrl(loc);
            if (!n || !sameOrigin(n, startOrigin)) options.warn?.('Invalid or out-of-scope location');
            if (n && sameOrigin(n, startOrigin)) {
                if (urls.length < MAX_SITEMAP_URLS) {
                    urls.push(n);
                }
            }
        });
        return urls;
    }
    catch {
        if (!options.signal?.aborted) options.warn?.('Download, size or decompression failed');
        return [];
    }
}
