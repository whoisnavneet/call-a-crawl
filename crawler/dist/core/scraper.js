import { load } from 'cheerio';
import { extractFormats, formatsFor } from './formats.js';
import { httpFetch, PlaywrightFetcher } from './fetchers.js';
import { extractPage, isLikelyJsShell, detectChallenge } from './extract.js';
import { extractMainContent } from './readability.js';
import { extractStructuredMetadata } from './schema.js';
import { htmlToMarkdown } from './markdown.js';
import { normalizeUrl } from './url.js';
import { fetchRobots } from './robots.js';
import { fetchAndParseSitemap } from './sitemap.js';
const DEFAULT_USER_AGENT = 'Call-a-Crawl/0.9.3-beta.2 (Webline Cloud; +https://crawl.webline.cloud/)';
/**
 * Scrapes a single URL and extracts clean Markdown, cleaned HTML, raw HTML,
 * internal/external links, and rich structured metadata (JSON-LD, OpenGraph, Twitter).
 * Features autonomous adaptive HTTP-to-Playwright escalation.
 */
export async function scrapeUrl(options, allowedOrigin) {
    const fail = (error, statusCode) => ({ success: false, error, statusCode });
    let formats;
    try {
        formats = formatsFor(options.formats);
        const target = new URL(options.url);
        if (target.username || target.password || (allowedOrigin && target.origin !== allowedOrigin))
            return fail('Unsupported URL');
    } catch (err) { return fail(err.message); }
    const norm = normalizeUrl(options.url);
    if (!norm) {
        return { success: false, error: 'Invalid URL provided' };
    }
    const onlyMainContent = options.onlyMainContent ?? true;
    const userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
    const origin = new URL(norm).origin;
    const subdomainMode = options.subdomainMode ?? 'all';
    const screenshot = formats.get('screenshot');
    const raw = formats.has('rawHtml') || formats.has('rawBase64');
    const mobile = formats.has('mobile');
    const expressions = formats.get('xpath')?.expressions;
    const urls = new Set();
    for (const rawUrl of formats.get('network')?.urls ?? []) {
        if (!URL.canParse(rawUrl, norm)) return fail('Invalid network URL');
        const target = new URL(rawUrl, norm);
        if (target.origin !== origin || target.username || target.password || target.search || target.hash)
            return fail('Network capture requires exact same-origin paths without queries');
        urls.add(target.href);
    }
    const render = Boolean(options.forceBrowser || screenshot || mobile || expressions || urls.size);
    if (allowedOrigin && render) return fail('Browser capture is available via REST only');
    const needsDom = [...formats.keys()].some(k => !['rawHtml', 'rawBase64'].includes(k));
    const data = {};
    let http;
    if (!render || raw) {
        http = await httpFetch(norm, origin, userAgent, false, subdomainMode, true, undefined, undefined,
            { raw, publicOnly: true, origin: allowedOrigin });
        if (http.error) return fail(http.error);
        if ([401, 403, 429].includes(http.status) || detectChallenge(http.html, http.status))
            return fail('Access restricted or security challenge detected', http.status);
        if (formats.has('rawHtml')) {
            if (http.html === null) return fail('Response is not HTML');
            data.rawHtml = http.html;
        }
        if (formats.has('rawBase64')) data.rawBase64 = http.body.toString('base64');
        if (!needsDom) return { success: true, data };
    }
    let result = http;
    if (render || (!allowedOrigin && http.status >= 200 && http.status < 300 && http.html && isLikelyJsShell(http.html))) {
        const pw = new PlaywrightFetcher(userAgent, origin, subdomainMode);
        try {
            const response = await pw.fetch(norm, 'domcontentloaded', {
                waitForSelector: options.waitForSelector, waitForMs: options.waitForMs,
                allowCrossOrigin: true, publicOnly: true, screenshot, mobile, expressions,
                urls: urls.size ? urls : undefined,
            });
            if (render || (response.html && !response.error)) result = response;
        } finally { await pw.close(); }
    }
    const { html, finalUrl, status: statusCode } = result;
    if ([401, 403, 429].includes(statusCode) || detectChallenge(html, statusCode))
        return fail('Access restricted or security challenge detected', statusCode);
    if (!html) return fail(result.error || 'Unable to retrieve HTML', statusCode);
    Object.assign(data, result.inspection);
    if (screenshot) {
        if (!result.screenshot) return fail('Screenshot unavailable', statusCode);
        data.screenshot = result.screenshot;
        if (formats.size === 1) return { success: true, data };
    }
    const $ = load(html);
    const structuredMeta = extractStructuredMetadata(html, finalUrl, $);
    const metadata = {
        title: structuredMeta.title,
        description: structuredMeta.description,
        canonical: structuredMeta.canonical,
        language: structuredMeta.language,
        author: structuredMeta.author,
        publishedTime: structuredMeta.publishedTime,
        modifiedTime: structuredMeta.modifiedTime,
        og: {
            title: structuredMeta.ogTitle,
            description: structuredMeta.ogDescription,
            image: structuredMeta.ogImage,
            type: structuredMeta.ogType,
            siteName: structuredMeta.ogSiteName,
        },
        twitter: {
            card: structuredMeta.twitterCard,
            title: structuredMeta.twitterTitle,
            description: structuredMeta.twitterDescription,
            image: structuredMeta.twitterImage,
        },
        schemaOrg: structuredMeta.jsonLd,
        statusCode,
        sourceURL: options.url,
        finalURL: finalUrl,
    };
    if (formats.has('metadata')) data.metadata = metadata;
    extractFormats(data, formats, $, html, finalUrl, origin, subdomainMode, metadata);
    // Readability mutates the document. Run it after all full-page extractors.
    if (formats.has('markdown') || formats.has('html')) {
        const md = formats.get('markdown');
        const main = onlyMainContent ? extractMainContent(html, finalUrl, $, md) : null;
        if (formats.has('html')) data.html = main?.cleanHtml ?? html;
        if (md) data.markdown = main?.markdown ?? htmlToMarkdown($, md);
    }
    return { success: true, data };
}
/**
 * Fast website mapper discovering reachable URLs via XML sitemaps, robots.txt,
 * and page link extraction.
 */
export async function mapWebsite(options) {
    const norm = normalizeUrl(options.url);
    if (!norm) {
        return { success: false, error: 'Invalid URL provided', links: [] };
    }
    const limit = Math.min(Math.max(options.limit ?? 5000, 1), 50_000);
    const userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
    const origin = new URL(norm).origin;
    const subdomainMode = options.subdomainMode ?? 'apex_www';
    const discovered = new Set();
    // 1. Check robots.txt and sitemaps
    try {
        const robots = await fetchRobots(origin, userAgent);
        const sitemapsToTry = new Set(robots.sitemaps);
        sitemapsToTry.add(`${origin}/sitemap.xml`);
        for (const smUrl of sitemapsToTry) {
            if (discovered.size >= limit)
                break;
            const sitemapLinks = await fetchAndParseSitemap(smUrl, origin, userAgent);
            for (const u of sitemapLinks) {
                if (discovered.size >= limit)
                    break;
                discovered.add(u);
            }
        }
    }
    catch {
        // Continue if sitemap parse fails
    }
    // 2. Fetch seed page and extract links directly
    if (discovered.size < limit) {
        try {
            const pageRes = await httpFetch(norm, origin, userAgent, false, subdomainMode, true);
            if (pageRes.html) {
                const ex = extractPage(pageRes.html, pageRes.finalUrl || norm, origin, subdomainMode);
                for (const u of ex.internalLinks) {
                    if (discovered.size >= limit)
                        break;
                    discovered.add(u);
                }
            }
        }
        catch {
            // Continue
        }
    }
    let results = Array.from(discovered);
    if (options.search) {
        const q = options.search.toLowerCase();
        results = results.filter((u) => u.toLowerCase().includes(q));
    }
    results.sort();
    if (results.length > limit) {
        results = results.slice(0, limit);
    }
    return {
        success: true,
        links: results,
    };
}
