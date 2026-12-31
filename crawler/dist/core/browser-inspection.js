import { auditAccessibility, designSystem, viewportChecks } from './page-audit.js';
// Capture only explicitly requested same-origin, public text responses.
// Never export request headers, cookies, or response headers.
export function captureNetwork(page, urls) {
    const pending = new Map();
    page.on('response', response => {
        const url = response.url();
        if (!urls.has(url) || pending.has(url) || response.request().method() !== 'GET') return;
        const headers = response.headers();
        const size = Number(headers['content-length']);
        const record = { url, status: response.status(), type: response.request().resourceType() };
        if (!response.ok() || !/^(text\/|application\/(?:json|javascript))/i.test(headers['content-type'] ?? '')
            || !Number.isSafeInteger(size) || size < 0 || size > 131072 || headers['content-encoding']
            || /private|no-store/i.test(headers['cache-control'] ?? '')) {
            pending.set(url, { ...record, skipped: true });
            return;
        }
        pending.set(url, response.body().then(bytes => bytes.length <= 131072
            ? { ...record, body: bytes.toString() } : { ...record, skipped: true })
            .catch(() => ({ ...record, skipped: true })));
    });
    return () => Promise.all([...pending.values()]);
}

export async function inspectLayout(page, options) {
    const result = {};
    if (options?.mobile) {
        const measure = () => page.evaluate(() => {
            const visible = selector => [...document.querySelectorAll(selector)].filter(el => el.getClientRects().length);
            const width = document.documentElement.clientWidth;
            return {
                viewportMeta: document.querySelector('meta[name="viewport"]')?.content ?? null,
                width, overflowPixels: Math.max(0, document.documentElement.scrollWidth - width),
                smallTargets: visible('a[href],button,input,select,textarea').filter(el => {
                    const rect = el.getBoundingClientRect();
                    return rect.width < 24 || rect.height < 24;
                }).length,
                smallTextBlocks: visible('p,li,label').filter(el => parseFloat(getComputedStyle(el).fontSize) < 12).length,
            };
        });
        result.mobile = await measure();
        if (options.devices) result.mobile.profiles = await viewportChecks(page,options.devices,measure);
    }
    if (options?.designSystem) result.designSystem = await page.evaluate(designSystem);
    if (options?.wcag) result.wcag = await auditAccessibility(page);
    if (options?.expressions) {
        result.xpath = await page.evaluate(expressions => expressions.map(expression => {
            try {
                const found = document.evaluate(expression, document, null, XPathResult.ORDERED_NODE_ITERATOR_TYPE, null);
                const values = [];
                for (let node; values.length < 100 && (node = found.iterateNext());)
                    values.push((node.textContent ?? '').trim().slice(0, 1024));
                return { expression, values };
            } catch { return { expression, error: 'Expected a valid node-set expression' }; }
        }), options.expressions);
    }
    return result;
}
