export function indexability(page) {
    if (!page || page.outcome !== 'success' || !(page.statusCode >= 200 && page.statusCode < 300)) return 'unavailable';
    const header = (page.xRobotsTag || '').split(/,\s*[\w-]+\s*:/)[0];
    const general = /^[\w-]+\s*:/.test(header.trim()) ? '' : header;
    if (/(?:^|[,\s])(noindex|none)(?=$|[,\s])/i.test([page.seo?.robots || page.robots, general].join(','))) return 'noindex';
    return page.canonical && page.canonical !== page.url && page.canonical !== page.finalUrl ? 'alternate' : 'candidate';
}

function validLanguage(lang) {
    if (lang === 'x-default') return true;
    try { return Boolean(lang && Intl.getCanonicalLocales(lang).length); }
    catch { return false; }
}

function checkSignals(p, pages, add) {
    const seo = p.seo;
    if (!seo) return;
    if (seo.canonicals.length > 1 || seo.canonicals.some(c => !c.url))
        add('CANONICAL_INVALID','indexability',{targets:seo.canonicals},'Declare one valid canonical URL.','high');
    const canonical = pages.get(p.canonical);
    if (canonical && (indexability(canonical) !== 'candidate' || canonical.redirectChain?.length))
        add('CANONICAL_TARGET_REVIEW','indexability',{target:p.canonical,state:indexability(canonical)},'Point to a direct, indexable canonical page.','medium');
    if (seo.jumps.length)
        add('HEADING_LEVEL_SKIP','content',{levels:seo.jumps},'Nest headings under the appropriate parent level.');
    if (seo.titleCount > 1 || seo.descriptionCount > 1)
        add('REPEATED_METADATA','content',{titles:seo.titleCount, descriptions:seo.descriptionCount},'Keep one title and one description.');
    if (seo.invalidJsonLd)
        add('JSON_LD_SYNTAX','content',{invalid:seo.invalidJsonLd},'Correct JSON syntax in the structured data script.','medium');
    const self = p.finalUrl || p.url;
    if (seo.alternates.length && !seo.alternates.some(x => x.url === self))
        add('HREFLANG_SELF_MISSING','indexability',{self},'Include this page in its own set of language alternatives.');
    const languages = new Set();
    for (const item of seo.alternates) {
        const target = pages.get(item.url);
        if (!item.url || !validLanguage(item.lang) || languages.has(item.lang) ||
            (target && indexability(target) !== 'candidate') ||
            (target?.seo && !target.seo.alternates.some(other => other.url === self)))
            add('HREFLANG_REVIEW','indexability',item,'Verify the locale, unique destination, indexability and reciprocal link.');
        languages.add(item.lang);
    }
    for (const item of seo.pagination) {
        const target = pages.get(item.url);
        if (!item.url || item.url === self || (target && target.statusCode >= 400))
            add('PAGINATION_TARGET','links',item,'Point prev and next links to the correct adjacent pages.');
    }
    const keys = [...new URL(self).searchParams.keys()];
    if (keys.length >= 4 || keys.length !== new Set(keys).size)
        add('URL_PARAMETERS','crawlability',{keys:keys.slice(0,20)},'Check whether parameter combinations duplicate the same content.','info');
    if (self.startsWith('http://'))
        add('HTTP_PAGE','security',{url:self},'Serve the page over HTTPS and update incoming links.');
}

export function runTechnicalAudit(store, crawlId) {
    const pages = store.pageSummaries(crawlId);
    if (!pages.length)
        return [];
    const findings = [];
    const now = new Date().toISOString();
    const pageByUrl = new Map();
    const pagesByHash = new Map();
    for (const p of pages) {
        pageByUrl.set(p.url, p);
        if (p.finalUrl && !pageByUrl.has(p.finalUrl)) {
            pageByUrl.set(p.finalUrl, p);
        }
        if (p.contentHash && (p.statusCode ?? 0) === 200 && p.wordCount > 20) {
            const list = pagesByHash.get(p.contentHash) ?? [];
            list.push(p.url);
            pagesByHash.set(p.contentHash, list);
        }
    }
    const seed = store.getCrawl(crawlId)?.options.startUrl;
    const incoming = new Map(store.all(`SELECT to_url, COUNT(*) n FROM links
        WHERE crawl_id=? AND internal=1 AND from_url<>to_url GROUP BY to_url`, crawlId).map(row => [row.to_url,row.n]));
    const sitemap = new Set(store.all('SELECT url FROM sitemap_entries WHERE crawl_id=?', crawlId).map(r => r.url));
    const issue = (targetUrl, issueId, category, evidence, recommendation, severity = 'low') =>
        findings.push({ crawlId, targetUrl, issueId, category, severity, evidence, recommendation, createdAt:now, confidence:0.9 });
    if (sitemap.size) {
        const missing = [...sitemap].filter(url => !pageByUrl.has(url));
        const extra = pages.filter(p => indexability(p) === 'candidate' && !sitemap.has(p.url));
        if (missing.length || extra.length)
            issue(seed, 'SITEMAP_COVERAGE', 'crawlability', { listed:sitemap.size, unvisited:missing.length,
                examples:missing.slice(0,20), outsideSitemap:extra.length, outsideExamples:extra.slice(0,20).map(p=>p.url) },
                'Check limits, filters and robots rules before adding missing canonical pages to the sitemap.', 'info');
    }
    // 1. Page-level audit rules
    for (const p of pages) {
        const status = p.statusCode ?? 0;
        const isSuccess = status >= 200 && status < 300;
        const add = (...args) => issue(p.url, ...args);
        if (p.errorCode === 'ERR_REDIRECT_LOOP')
            add('REDIRECT_LOOP','crawlability',{hops:p.redirectChain},'Remove the circular redirect and point each source at a live destination.','critical');
        if (sitemap.has(p.url) && (indexability(p) !== 'candidate' || p.redirectChain?.length))
            add('SITEMAP_TARGET_REVIEW','indexability',{status, state:indexability(p)},'Keep only live canonical, indexable URLs in the sitemap.','medium');
        if (isSuccess && Array.isArray(p.accessibility) && p.accessibility.length)
            findings.push({ crawlId, targetUrl: p.url, issueId: 'REVIEW_ACCESSIBILITY',
                category: 'accessibility', severity: 'low', confidence: 0.7,
                evidence: { checks: p.accessibility },
                recommendation: 'Review labels, headings, language and alternative text. Check the page manually.',
                createdAt: now });
        if (isSuccess && Array.isArray(p.proofread) && p.proofread.length)
            findings.push({ crawlId, targetUrl: p.url, issueId: 'REVIEW_COPY',
                category: 'content', severity: 'low', confidence: 0.7,
                evidence: { count: p.proofread.length, examples: p.proofread.slice(0, 5) },
                recommendation: 'Check possible spelling mistakes and repeated words in context.',
                createdAt: now });
        // Rule: Broken Page (4xx)
        if (status >= 400 && status < 500) {
            findings.push({
                crawlId,
                targetUrl: p.url,
                issueId: 'SEO_BROKEN_PAGE_4XX',
                category: 'crawlability',
                severity: 'critical',
                confidence: 1.0,
                evidence: { statusCode: status, fetchMethod: p.fetchMethod, error: p.error },
                recommendation: 'Fix or restore the broken URL, or configure a 301 permanent redirect to a relevant live destination.',
                createdAt: now,
            });
        }
        // Rule: Server Error (5xx)
        if (status >= 500 && status < 600) {
            findings.push({
                crawlId,
                targetUrl: p.url,
                issueId: 'TECH_SERVER_ERROR_5XX',
                category: 'crawlability',
                severity: 'critical',
                confidence: 1.0,
                evidence: { statusCode: status, fetchMethod: p.fetchMethod, error: p.error },
                recommendation: 'Investigate application logs, database connection pools, or upstream gateway timeouts causing 5xx server errors.',
                createdAt: now,
            });
        }
        // Rule: Redirect Chain (>= 2 hops)
        if (p.redirectChain && p.redirectChain.length >= 2) {
            findings.push({
                crawlId,
                targetUrl: p.url,
                issueId: 'CRAWL_REDIRECT_CHAIN',
                category: 'crawlability',
                severity: 'medium',
                confidence: 1.0,
                evidence: { hopCount: p.redirectChain.length, hops: p.redirectChain, finalUrl: p.finalUrl },
                recommendation: 'Update internal links directly to the final destination URL to eliminate redirect latency and preserve link equity.',
                createdAt: now,
            });
        }
        // Rule: Blocked by robots.txt
        if (p.outcome === 'skipped_robots') {
            findings.push({
                crawlId,
                targetUrl: p.url,
                issueId: 'CRAWL_BLOCKED_ROBOTS',
                category: 'crawlability',
                severity: 'info',
                confidence: 1.0,
                evidence: { outcome: p.outcome, error: p.error },
                recommendation: 'Confirm whether search engine robots should intentionally be disallowed from crawling this path in robots.txt.',
                createdAt: now,
            });
        }
        // Rules for HTML 200 OK pages
        if (isSuccess && p.outcome === 'success') {
            checkSignals(p, pageByUrl, add);
            if (indexability(p) === 'noindex') {
                findings.push({
                    crawlId,
                    targetUrl: p.url,
                    issueId: 'SEO_INDEX_NOINDEX',
                    category: 'indexability',
                    severity: 'medium',
                    confidence: 1.0,
                    evidence: { robotsDirective: p.seo?.robots || p.robots, header:p.xRobotsTag },
                    recommendation: 'Remove the noindex directive if you want this page indexed and eligible for search engine rankings.',
                    createdAt: now,
                });
            }
            // Rule: Canonical Missing
            if (!p.canonical) {
                findings.push({
                    crawlId,
                    targetUrl: p.url,
                    issueId: 'SEO_CANONICAL_MISSING',
                    category: 'indexability',
                    severity: 'low',
                    confidence: 1.0,
                    evidence: { canonical: null },
                    recommendation: 'Add a self-referential <link rel="canonical"> tag to prevent duplicate content ambiguities.',
                    createdAt: now,
                });
            }
            else if (p.canonical !== p.url && p.canonical !== p.finalUrl) {
                findings.push({
                    crawlId,
                    targetUrl: p.url,
                    issueId: 'SEO_CANONICAL_MISMATCH',
                    category: 'indexability',
                    severity: 'medium',
                    confidence: 0.95,
                    evidence: { declaredCanonical: p.canonical, actualUrl: p.url },
                    recommendation: 'Verify that canonicalizing this URL to an alternate destination is intended and properly configured.',
                    createdAt: now,
                });
            }
            // Rule: Title Missing
            if (!p.title || p.title.trim() === '') {
                findings.push({
                    crawlId,
                    targetUrl: p.url,
                    issueId: 'SEO_TITLE_MISSING',
                    category: 'content',
                    severity: 'high',
                    confidence: 1.0,
                    evidence: { title: null },
                    recommendation: 'Add a concise, descriptive <title> tag between 30 and 60 characters.',
                    createdAt: now,
                });
            }
            else if (p.title.length < 30 || p.title.length > 60) {
                findings.push({
                    crawlId,
                    targetUrl: p.url,
                    issueId: 'SEO_TITLE_LENGTH',
                    category: 'content',
                    severity: 'low',
                    confidence: 1.0,
                    evidence: { titleLength: p.title.length, title: p.title },
                    recommendation: `Adjust title length (${p.title.length} characters) to the optimal 30–60 character range to prevent truncation.`,
                    createdAt: now,
                });
            }
            // Rule: Meta Description Missing
            if (!p.description || p.description.trim() === '') {
                findings.push({
                    crawlId,
                    targetUrl: p.url,
                    issueId: 'SEO_DESC_MISSING',
                    category: 'content',
                    severity: 'medium',
                    confidence: 1.0,
                    evidence: { description: null },
                    recommendation: 'Add an informative meta description between 120 and 160 characters to optimize search snippet click-through rates.',
                    createdAt: now,
                });
            }
            // Rule: H1 Heading Missing
            if (!p.h1 || p.h1.length === 0) {
                findings.push({
                    crawlId,
                    targetUrl: p.url,
                    issueId: 'SEO_H1_MISSING',
                    category: 'content',
                    severity: 'high',
                    confidence: 1.0,
                    evidence: { h1Count: 0 },
                    recommendation: 'Add a single primary <h1> heading to clearly establish the main page topic for users and search engines.',
                    createdAt: now,
                });
            }
            else if (p.h1.length > 1) {
                findings.push({
                    crawlId,
                    targetUrl: p.url,
                    issueId: 'SEO_H1_MULTIPLE',
                    category: 'content',
                    severity: 'low',
                    confidence: 1.0,
                    evidence: { h1Count: p.h1.length, headings: p.h1 },
                    recommendation: 'Consolidate multiple <h1> tags into one primary <h1> and use <h2> and <h3> for subheadings.',
                    createdAt: now,
                });
            }
            // Rule: Thin Content
            if (p.wordCount < 50) {
                findings.push({
                    crawlId,
                    targetUrl: p.url,
                    issueId: 'SEO_THIN_CONTENT',
                    category: 'content',
                    severity: 'medium',
                    confidence: 0.9,
                    evidence: { wordCount: p.wordCount },
                    recommendation: 'Expand page copy with substantive, authoritative content to avoid low-content search evaluation.',
                    createdAt: now,
                });
            }
            // Rule: Duplicate Content Hash
            if (p.contentHash) {
                const matches = pagesByHash.get(p.contentHash);
                if (matches && matches.length > 1 && matches[0] !== p.url) {
                    findings.push({
                        crawlId,
                        targetUrl: p.url,
                        issueId: 'SEO_DUPLICATE_CONTENT',
                        category: 'content',
                        severity: 'medium',
                        confidence: 0.95,
                        evidence: { duplicateCount: matches.length - 1, duplicateUrls: matches.slice(0, 21).filter((u) => u !== p.url).slice(0, 20) },
                        recommendation: 'Differentiate body copy across duplicate pages or consolidate them with a canonical link.',
                        createdAt: now,
                    });
                }
            }
            // Rule: Orphan Page (no other internal sources in this crawl)
            if (p.url !== seed) {
                const count = incoming.get(p.url) || 0;
                if (count === 1)
                    add('SINGLE_INLINK','links',{count},'Review opportunities for contextual internal links.','info');
                if (count === 0) {
                    findings.push({
                        crawlId,
                        targetUrl: p.url,
                        issueId: 'SEO_ORPHAN_PAGE',
                        category: 'links',
                        severity: 'medium',
                        confidence: 1.0,
                        evidence: { depth: p.depth, inlinksCount: 0, inSitemap:sitemap.has(p.url) },
                        recommendation: 'Link this page from internal navigation, parent category hubs, or relevant articles to avoid orphan status.',
                        createdAt: now,
                    });
                }
            }
        }
    }
    // Only report observed responses. Never infer failure from an unvisited URL.
    const links = store.st('SELECT from_url, to_url, internal, anchor_text FROM links WHERE crawl_id=?');
    for (const link of links.iterate(crawlId)) {
        const target = pageByUrl.get(link.to_url);
        const evidence = { targetUrl:link.to_url, targetStatus:target?.statusCode, anchor:link.anchor_text };
        if (target?.statusCode >= 400)
            issue(link.from_url, link.internal ? 'SEO_BROKEN_INTERNAL_LINK' : 'SEO_BROKEN_EXTERNAL_LINK',
                'links', evidence, 'Replace or remove the broken link after checking its destination.', 'high');
        if (link.internal && target?.redirectChain?.length)
            issue(link.from_url, 'INTERNAL_REDIRECT','links',{...evidence, finalUrl:target.finalUrl},
                'Link directly to the working destination after reviewing the redirect.');
        if (link.anchor_text && /^(click here|here|read more|learn more)$/i.test(link.anchor_text.trim()))
            issue(link.from_url, 'GENERIC_ANCHOR','links',evidence,'Use descriptive link text that identifies its destination.','info');
    }
    // 3. Asset-level audit rules (Missing Alt Text & Mixed Content)
    const assets = store.st('SELECT page_url AS pageUrl, url, asset_type AS assetType, alt FROM assets WHERE crawl_id=?');
    for (const a of assets.iterate(crawlId)) {
        if (a.assetType === 'image' && (!a.alt || a.alt.trim() === '')) {
            findings.push({
                crawlId,
                targetUrl: a.pageUrl,
                issueId: 'SEO_IMG_MISSING_ALT',
                category: 'content',
                severity: 'medium',
                confidence: 1.0,
                evidence: { imageUrl: a.url, alt: a.alt },
                recommendation: `Add a descriptive alt attribute to image ${a.url} on ${a.pageUrl} for accessibility and image indexing.`,
                createdAt: now,
            });
        }
        if (a.pageUrl.startsWith('https://') && a.url.startsWith('http://')) {
            findings.push({
                crawlId,
                targetUrl: a.pageUrl,
                issueId: 'SEC_MIXED_CONTENT',
                category: 'security',
                severity: 'medium',
                confidence: 1.0,
                evidence: { assetUrl: a.url, assetType: a.assetType },
                recommendation: `Update insecure HTTP resource ${a.url} to HTTPS to eliminate mixed-content security warnings.`,
                createdAt: now,
            });
        }
    }
    // 4. Form-level audit rules (CSRF on POST Forms)
    const forms = store.queryForms(crawlId);
    for (const f of forms) {
        if (f.method === 'POST' && !f.hasCsrf) {
            findings.push({
                crawlId,
                targetUrl: f.pageUrl,
                issueId: 'SEC_FORM_UNPROTECTED',
                category: 'security',
                severity: 'high',
                confidence: 0.95,
                evidence: { action: f.action, method: 'POST', formId: f.formId },
                recommendation: `Include a secure CSRF anti-forgery token in the POST form submitting to ${f.action} on ${f.pageUrl}.`,
                createdAt: now,
            });
        }
    }
    return findings;
}

// Shared by stored findings, the desktop inspector and exports, including older projects.
const guidance = [
    [/HREFLANG/, 'Incorrect alternates can send visitors to the wrong language.', 'Compare the locale and return link in both pages’ head elements.'],
    [/CANONICAL/, 'Search engines may consolidate signals on a different URL.', 'Inspect the canonical in the rendered head and follow its destination.'],
    [/NOINDEX|ROBOTS/, 'A crawler may skip this content or exclude it from search.', 'Compare robots.txt, response headers and robots meta directives for the intended crawler.'],
    [/SITEMAP/, 'A sitemap can advertise unavailable pages or omit useful ones.', 'Compare the submitted XML with the crawl scope, limits and final page statuses.'],
    [/REDIRECT/, 'Extra hops slow access and loops can prevent a page from loading.', 'Follow the recorded Location headers until the last response.'],
    [/BROKEN|ERROR|4XX|5XX/, 'Users and crawlers may be unable to reach the resource.', 'Open the recorded destination and confirm its HTTP status and referring link.'],
    [/ORPHAN|INLINK|ANCHOR|PAGINATION/, 'Navigation affects how people and crawlers discover pages.', 'Review referring pages, link text, depth and crawl exclusions.'],
    [/JSON_LD/, 'Invalid markup can prevent structured data from being understood.', 'Parse each JSON-LD block and compare it with the visible page.'],
    [/SEC_|HTTP_PAGE/, 'Insecure requests may expose data or fail in browsers.', 'Review the page protocol, resource URLs and form targets in browser developer tools.'],
    [/ALT|ACCESSIBILITY/, 'Missing accessible labels can hide information from readers.', 'Inspect the accessibility tree and confirm whether images are decorative.'],
    [/URL_PARAMETERS|DUPLICATE/, 'Repeated content can consume crawl time and split signals.', 'Compare visible content and canonical URLs across the examples.'],
    [/TITLE|DESC|METADATA/, 'Unclear metadata can make search results difficult to distinguish.', 'Inspect the title and description in the document head and compare with the visible page.'],
];
export function explainIssue(id) {
    const [,impact,verify] = guidance.find(([re])=>re.test(id)) ||
        [null,'Readers may struggle to understand or navigate the content.',
            'Check the recorded evidence against the rendered document and its heading outline.'];
    return {issue:id.replace(/^(SEO|TECH|SEC)_/,'').replaceAll('_',' ').toLowerCase(),impact,verify};
}
