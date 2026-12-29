import { phones, phoneRegion, project, checkSchema } from './structured.js';
import { load } from 'cheerio';
import { extractAssets } from './assets.js';
import { extractCustomFields, extractPage } from './extract.js';
import { normalizeUrl } from './url.js';

export const formatNames = ['markdown', 'metadata', 'links', 'html', 'rawHtml', 'rawBase64',
    'emails', 'phoneNumbers', 'parse', 'images', 'json', 'product', 'branding', 'screenshot', 'mobile', 'accessibility', 'proofread', 'network', 'xpath'];
const options = {
    markdown: ['includeImages', 'includeLinks', 'sourcePreference'], links: ['includeText'], images: ['detailed','enrich','dedupe'],
    json: ['schema'], phoneNumbers: ['defaultCountry'],
    parse: ['rules'], product: ['dedupeImages'],
    proofread: ['replacements'], network: ['urls'], xpath: ['expressions'],
    screenshot: ['clip', 'selector', 'fullPage', 'viewport', 'format', 'quality', 'settleAnimations'],
};
function requireOption(ok, message) {
    if (!ok) throw new Error(message);
}
const text = (s, size) => typeof s === 'string' && s.trim().length > 0 && s.length <= size;
const integer = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
export function formatsFor(input = ['markdown', 'metadata']) {
    requireOption(Array.isArray(input) && input.length && input.length <= formatNames.length, 'Select one or more formats');
    const selected = new Map();
    for (const item of input) {
        const f = typeof item === 'string' ? { type: item } : item;
        const type = f?.type;
        requireOption(formatNames.includes(type) && !selected.has(type), 'Unknown or duplicate format');
        for (const key of Object.keys(f)) {
            if (key === 'type') continue;
            requireOption(options[type]?.includes(key), 'Unsupported option for ' + type);
            if (['includeImages', 'includeLinks', 'includeText', 'detailed', 'dedupeImages', 'fullPage', 'settleAnimations'].includes(key))
                requireOption(typeof f[key] === 'boolean', key + ' must be boolean');
        }
        if (type === 'json' && f.schema !== undefined) checkSchema(f.schema);
        if (type === 'phoneNumbers') phoneRegion(f.defaultCountry);
        if (type === 'markdown' && f.sourcePreference !== undefined) {
            const prefs = f.sourcePreference;
            requireOption(Array.isArray(prefs) && integer(prefs.length,1,2) && new Set(prefs).size === prefs.length
                && prefs.every(v => ['html-conversion','markdown-direct'].includes(v)), 'Invalid Markdown preference list');
        }
        if (type === 'images') {
            requireOption(f.dedupe === undefined || f.dedupe === 'visual', 'Use visual deduplication');
            if (f.enrich !== undefined) requireOption(Array.isArray(f.enrich) && integer(f.enrich.length,1,3)
                && f.enrich.every(v => ['dimensions','classification','file'].includes(v)), 'Invalid image enrichment');
        }
        if (type === 'parse') {
            requireOption(Array.isArray(f.rules) && integer(f.rules.length, 1, 20), 'Supply 1 to 20 CSS rules');
            const names = new Set();
            for (const r of f.rules) {
                requireOption(text(r?.name, 64) && !Object.hasOwn(Object.prototype, r.name) && !names.has(r.name)
                    && text(r.selector, 256) && !r.selector.trim().startsWith('<')
                    && ['text', 'html', 'attribute'].includes(r.type ?? 'text')
                    && (r.type !== 'attribute' || text(r.attribute, 64))
                    && Object.keys(r).every(k => ['name','selector','type','attribute'].includes(k)), 'Invalid CSS rule');
                try { load('<p/>')(r.selector); } catch { throw new Error('Invalid CSS selector'); }
                names.add(r.name);
            }
        }
        if (type === 'proofread' && f.replacements !== undefined)
            requireOption(f.replacements && typeof f.replacements === 'object' && !Array.isArray(f.replacements)
                && Object.keys(f.replacements).length <= 500 && Object.entries(f.replacements).every(([k,v]) =>
                    /^[a-z]{1,64}$/.test(k) && text(v, 100)), 'Use up to 500 lowercase replacement words');
        if (type === 'network' || type === 'xpath') {
            const list = type === 'network' ? f.urls : f.expressions;
            requireOption(Array.isArray(list) && integer(list.length, 1, 10) && list.every(s => text(s, 512)),
                'Provide 1 to 10 URLs or XPath expressions');
        }
        if (type === 'screenshot') {
            requireOption(['png', 'jpeg'].includes(f.format ?? 'png'), 'Use png or jpeg');
            requireOption(f.quality === undefined || (f.format === 'jpeg' && integer(f.quality, 1, 100)), 'Quality requires JPEG and a value from 1 to 100');
            requireOption(f.selector === undefined || (!f.fullPage && text(f.selector, 256)), 'Choose a selector or full page');
            if (f.clip !== undefined) {
                const c = f.clip;
                requireOption(!f.selector && !f.fullPage && integer(c?.x,0,16000) && integer(c?.y,0,16000)
                    && integer(c.width,1,16000) && integer(c.height,1,16000) && c.width*c.height <= 16000000,
                    'Supply a bounded clip instead of selector or fullPage');
            }
            if (f.viewport !== undefined)
                requireOption(integer(f.viewport?.width, 240, 2560) && integer(f.viewport?.height, 240, 2560), 'Viewport dimensions must be 240–2560');
        }
        selected.set(type, f);
    }
    return selected;
}

function emails($, value) {
    const scheme = 'mailto:';
    const values = new Set();
    function collect(s) {
        const pattern = /[a-z0-9._%+-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,63}\b/gi;
        for (const [match] of s.matchAll(pattern)) {
            if ((/^\.|\.@|\.\.|@-|\.-|-(?:\.|$)/.test(match) || match.length > 254)) continue;
            values.add(match.toLowerCase());
        }
    }
    $('a[href]').each((_, el) => {
        const href = $(el).attr('href').trim();
        if (!href.toLowerCase().startsWith(scheme)) return;
        try { collect(decodeURIComponent(href.slice(scheme.length).split(/[?;]/)[0])); }
        catch { /* Ignore malformed URL escapes. */ }
    });
    collect(value);
    return [...values];
}

function productData(metadata, url, dedupe) {
    const product = metadata.schemaOrg.find(obj => [obj['@type']].flat().some(t => ['Product', 'ProductGroup'].includes(t)));
    if (!product) return null;
    const items = value => [value ?? []].flat().filter(Boolean);
    const images = items(product.image).map(img => typeof img === 'string' ? img : img.url)
        .filter(Boolean).map(src => normalizeUrl(src, url)).filter(Boolean);
    const details = p => {
        const offer = items(p.offers)[0] ?? {};
        return { title: p.name ?? null, sku: p.sku ?? null, price: offer.price ?? offer.lowPrice ?? null,
            currency: offer.priceCurrency ?? null, availability: offer.availability ?? null };
    };
    return { ...details(product), brand: product.brand?.name ?? product.brand ?? null,
        images: dedupe ? [...new Set(images)] : images, variants: items(product.hasVariant).map(details) };
}

export function extractFormats(data, formats, $, html, url, origin, scope, metadata) {
    if (formats.has('accessibility')) data.accessibility = reviewMarkup($);
    if (formats.has('proofread')) data.proofread = checkCopy($, formats.get('proofread').replacements);
    if (formats.has('parse'))
        data.parsed = extractCustomFields(html, formats.get('parse').rules, $);
    if (formats.has('links')) {
        const page = extractPage(html, url, origin, scope, $);
        data.links = [...new Set([...page.internalLinks, ...page.externalLinks])];
    }
    if (formats.has('images') || formats.get('links')?.includeText) {
        const assets = extractAssets(html, url, origin, scope, $);
        if (formats.has('images')) {
            data.images = assets.images.map(img => img.url);
            if (formats.get('images').detailed || formats.get('images').enrich || formats.get('images').dedupe) data.imageDetails = assets.images;
        }
        if (formats.get('links')?.includeText)
            data.linksWithText = assets.detailedLinks.map(link => ({ url: link.toUrl, text: link.anchorText ?? '' }));
    }
    if (formats.has('product')) data.product = productData(metadata, url, formats.get('product').dedupeImages !== false);
    if (formats.has('branding')) {
        const resolve = src => src ? normalizeUrl(src, url) : null;
        const css = $('style').text() + '\n' + $('[style]').map((_, el) => $(el).attr('style')).get().join('\n');
        const unique = re => [...new Set(Array.from(css.matchAll(re), m => m[1].trim()))].slice(0, 32);
        data.branding = {
            name: metadata.og.siteName || metadata.title,
            logo: resolve($('img[alt*="logo" i], img[class*="logo" i]').first().attr('src')),
            favicon: resolve($('link[rel~="icon" i]').first().attr('href')),
            themeColor: $('meta[name="theme-color"]').attr('content') ?? null,
            colors: unique(/(?:^|[:\s,])(#[0-9a-f]{3,8})\b/gi),
            fonts: unique(/font-family\s*:\s*([^;}]+)/gi),
        };
    }
    if (formats.has('json')) data.json = formats.get('json').schema ? project($, formats.get('json').schema, url) : { title: metadata.title, description: metadata.description,
        url, headings: $('h1,h2,h3').map((_, el) => $(el).text().trim()).get(), schemaOrg: metadata.schemaOrg };
    if (formats.has('emails') || formats.has('phoneNumbers')) {
        const body = $('body').clone();
        body.find('script,style,noscript,template,[hidden],[aria-hidden="true"]').remove();
        body.find('br,p,div,li,td,a,section').each((_, el) => { $(el).before(' ').after(' '); });
        if (formats.has('emails')) data.emails = emails($, body.text());
        if (formats.has('phoneNumbers')) {
            data.phoneDetails = phones($, body.text(), formats.get('phoneNumbers').defaultCountry);
            data.phoneNumbers = data.phoneDetails.map(p => p.number);
        }
    }
}

// Static diagnostics. Manual review is still needed for accessible names and semantics.
export function reviewMarkup($) {
    const issues = [];
    const issue = (rule, count) => { if (count) issues.push({ rule, count }); };
    issue('document-language', $('html').attr('lang')?.trim() ? 0 : 1);
    issue('page-title', $('title').text().trim() ? 0 : 1);
    issue('missing-image-alt', $('img:not([alt])').length);
    const labels = new Set($('label[for]').map((_, el) => $(el).attr('for')).get());
    let unnamed = 0;
    $('input:not([type=hidden]),select,textarea,button,a[href]').each((_, el) => {
        const node = $(el);
        if (node.attr('aria-label')?.trim() || node.attr('aria-labelledby')?.trim() ||
            node.attr('title')?.trim() || node.closest('label').length || labels.has(node.attr('id'))) return;
        if (node.is('button,a') && (node.text().trim() || node.find('img[alt]').attr('alt')?.trim())) return;
        if (node.is('input[type=submit],input[type=reset],input[type=button]') && node.attr('value')) return;
        unnamed++;
    });
    issue('check-accessible-name', unnamed);
    let previous = 0, jumps = 0;
    $('h1,h2,h3,h4,h5,h6').each((_, el) => {
        const level = Number(el.name[1]);
        if (level > previous + 1) jumps++;
        previous = level;
    });
    issue('heading-level-skipped', jumps);
    return issues;
}

export function checkCopy($, replacements = {}) {
    const body = $('body').clone();
    body.find('script,style,noscript,code,pre,template,[hidden]').remove();
    body.find('p,li,h1,h2,h3,br,div').each((_, el) => { $(el).after('\n'); });
    const dictionary = new Map(Object.entries({ teh:'the', recieve:'receive', seperate:'separate',
        definately:'definitely', occured:'occurred', accomodate:'accommodate', ...replacements }));
    const findings = [];
    for (const line of body.text().split('\n')) {
        let last;
        for (const token of line.matchAll(/\b[a-z]+\b/gi)) {
            const word = token[0].toLowerCase();
            const add = (rule, suggestion) => findings.push({ rule, word: token[0], suggestion,
                context: line.slice(Math.max(0, token.index - 35), token.index + 50) });
            if (dictionary.has(word)) add('spelling', dictionary.get(word));
            if (last && last.word === word && /^\s+$/.test(line.slice(last.end, token.index)))
                add('repeated-word', 'Remove repeated word');
            last = { word, end: token.index + word.length };
            if (findings.length >= 100) return findings.slice(0, 100);
        }
    }
    return findings;
}
