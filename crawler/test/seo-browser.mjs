import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { Store } from '../dist/core/store.js';
import { CrawlManager } from '../dist/core/manager.js';
import { buildServer } from '../dist/server.js';

const store = new Store(':memory:');
const app = buildServer(new CrawlManager(store));
const browser = await chromium.launch();
try {
    const origin = await app.listen({ host:'127.0.0.1', port:0 });
    const page = await browser.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', err => console.error(err));
    const findings = Array.from({length:54}, (_,i) => ({
        issueId: i===0 ? 'SEO_BROKEN_PAGE' : i===1 ? 'NOTE' : 'SEO_TITLE_MISSING',
        category: i===0 ? 'links' : 'content', severity: i===0 ? 'critical' : i===1 ? 'info' : 'low',
        targetUrl: 'https://example.org/' + i%10, confidence:1, recommendation:'Review page',
    }));
    await page.route('**/api/crawls/fixture/audit', route => route.fulfill({json:{
        findings, summary:{ healthScore:71, evaluatedPages:10, byCategory:{links:1, content:53},
            bySeverity:{critical:1, info:1, low:52} },
    }}));
    await page.goto(origin);
    await page.evaluate(async () => {
        current = 'fixture';
        document.getElementById('view-workspace').style.display='block';
        document.getElementById('wspane-audit').style.display='block';
        await refreshAudit();
    });
    const count = async n => assert.equal(await page.locator('.issue-card').count(), n);
    await count(50);
    await page.click('#seo-more');
    await count(54);
    assert.equal(await page.innerText('#health-score-circle'), '71');
    assert.match(await page.locator('#seo-rules button').first().innerText(), /broken page/i);
    await page.click('[data-level="info"]');
    await count(1);
    await page.click('[data-level="low"]');
    await count(50);
    await page.click('#audit-cat-links');
    await count(0);
    await page.click('[data-rule="SEO_TITLE_MISSING"]');
    assert.match(await page.innerText('#seo-matches'), /50 of 52/);
    await page.fill('#input-audit-search','no such issue');
    await count(0);
    await page.click('#seo-clear');
    await count(50);
    for (const width of [390, 1366]) {
        await page.setViewportSize({width,height:850});
        assert.ok(await page.locator('.seo-grid').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    }
    await page.evaluate(async () => { current=null; await refreshAudit(); });
    assert.equal(await page.locator('.seo-grid').isVisible(), false);
} finally {
    await browser.close();
    await app.close();
    store.close();
}
