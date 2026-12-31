import { createServer } from 'node:http';
import { PlaywrightFetcher } from '../dist/core/fetchers.js';
import { inspectLayout } from '../dist/core/browser-inspection.js';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { Store } from '../dist/core/store.js';
import { CrawlManager } from '../dist/core/manager.js';
import { buildServer } from '../dist/server.js';

const store = new Store(':memory:');
const app = buildServer(new CrawlManager(store));
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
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
    store.createCrawl('fixture',{startUrl:'https://example.org/'},'completed');
    await page.goto(origin);
    await page.click('#tab-scraper');
    await page.click('#extract-options summary');
    await page.check('#extract-fields input[value="mobile"]');
    await page.selectOption('#audit-devices','all');
    await page.check('#audit-session');
    assert.equal(await page.isChecked('#extract-fields input[value="rawHtml"]'),false);
    assert.equal(await page.evaluate(()=>selectedFormats().find(f=>f.type==='mobile').devices.length),4);
    await page.reload();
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
    await page.locator('details').filter({has:page.locator('#ins-save')}).locator('summary').first().click();
    await page.fill('#ins-name','Shop');
    await page.fill('#ins-pattern','/products/');
    await page.click('#ins-save');
    await page.waitForFunction(()=>document.getElementById('ins-profile').value==='Shop');
    await page.click('#ins-dashboard');
    await page.waitForSelector('#ins-output table');
    assert.match(await page.innerText('#ins-output'),/fixture/);
    await page.click('#ins-traffic-fields >> xpath=../summary');
    await page.click('#ins-traffic');
    await page.getByText(/0 matches · 0 bytes/).waitFor();
    await page.click('#ins-clusters');
    await page.getByText(/0 pages scanned/).waitFor();
    await page.evaluate(async () => { current=null; await refreshAudit(); });
    assert.equal(await page.locator('.seo-grid').isVisible(), false);
    await page.evaluate(async () => {
        document.getElementById('profile-name').value='Products';
        document.getElementById('list-only').checked=true;
        addCustomRuleRow({type:'source',regex:'product',name:'sku',selector:''});
        await editProfiles('save');
        document.getElementById('list-only').checked=false;
        await editProfiles('apply');
    });
    assert.equal(await page.isChecked('#list-only'), true);
    assert.equal(await page.inputValue('.crule-type'),'source');
    for (let i=0;i<112;i++) store.savePage('fixture',{url:'https://example.org/'+i,depth:1,statusCode:200,
        outcome:'success',fetchMethod:'http',fallbackReason:null,h1:[],title:'Product '+i});
    await page.evaluate(async () => {
        current='fixture';
        document.getElementById('wspane-results').style.display='block';
        await refresh(true);
    });
    assert.equal(await page.locator('#pages tr').count(),100);
    await page.locator('#page-forward').dispatchEvent('click');
    await page.waitForFunction(()=>document.querySelectorAll('#pages tr').length===12);
    await page.locator('#page-columns input').first().evaluate(el=>el.click());
    assert.equal(await page.locator('#pages tr:first-child td:nth-child(2)').evaluate(el=>getComputedStyle(el).display),'none');
    await page.evaluate(()=>{
        const field=document.getElementById('filter-search');
        field.value='Product 111';
        field.dispatchEvent(new Event('input'));
    });
    await page.waitForFunction(()=>document.querySelectorAll('#pages tr').length===1);
    await page.locator('#pages tr').first().dispatchEvent('contextmenu',{clientX:80,clientY:140});
    assert.ok(await page.isVisible('#row-filter'));
    await page.click('#row-filter');
    assert.match(await page.inputValue('#filter-search'),/111$/);
    await page.evaluate(()=>{
        const depth=document.getElementById('maxDepth');
        depth.value=7;
        depth.dispatchEvent(new Event('change'));
        depth.value=2;
        document.getElementById('restore-limits').click();
    });
    assert.equal(await page.inputValue('#maxDepth'),'7');
    store.createCrawl('baseline',{startUrl:'https://example.org/'},'completed');
    await page.evaluate(()=>{
        document.querySelector('#compare-target-crawl').replaceChildren(new Option('baseline','baseline'));
        document.querySelector('#report-client').value='Northwind Studio';
        document.querySelector('#report-template').value='brief';
        document.querySelector('#report-trend').checked=true;
    });
    const [pdf]=await Promise.all([page.waitForEvent('download',{timeout:20000}),
        page.locator('#custom-pdf').dispatchEvent('click')]);
    assert.equal(await pdf.failure(),null);
    assert.match(pdf.suggestedFilename(),/report[.]pdf$/);
    const fixture=createServer((req,res)=>{
        res.setHeader('content-type','text/html');
        const signedIn=req.headers.cookie==='session=fixture';
        res.end('<main>'+(signedIn?'Account':'Public')+' '+('test '.repeat(60))+'</main>');
    });
    await new Promise(ok=>fixture.listen(0,'127.0.0.1',ok));
    try {
        const site='http://127.0.0.1:'+fixture.address().port;
        const fetcher=new PlaywrightFetcher('Test',site);
        const opts={restrictedOrigin:site};
        const launcher={launch:async()=>browser};
        const sessionState={origins:[],cookies:[{name:'session',value:'fixture',domain:'127.0.0.1',
            path:'/',expires:-1,secure:false,httpOnly:true,sameSite:'Lax'}]};
        const signed=await fetcher.fetch(site+'/', 'domcontentloaded',{...opts,sessionState},launcher);
        assert.match(signed.html,/Account/);
        const fresh=await fetcher.fetch(site+'/', 'domcontentloaded',opts,launcher);
        assert.match(fresh.html,/Public/);
    } finally { fixture.close(); }
    const sample=await browser.newPage({viewport:{width:1280,height:800}});
    await sample.setContent('<html lang="en"><title>Audit</title><style>:root{--brand-color:#900}button{color:var(--brand-color)}</style><main><button></button><div style="width:450px">Hello</div></main></html>');
    const checks=await inspectLayout(sample,{mobile:true,devices:['compact','phone','landscape','tablet'],designSystem:true,wcag:true});
    assert.equal(checks.mobile.profiles.length,4);
    assert.ok(checks.mobile.profiles[0].overflowPixels>0);
    assert.equal(checks.mobile.profiles[3].overflowPixels,0);
    assert.equal(sample.viewportSize().width,1280);
    assert.equal(checks.designSystem.variables['--brand-color'],'#900');
    assert.ok(checks.wcag.violations.some(r=>r.id==='button-name'));
} finally {
    await browser.close();
    await app.close();
    store.close();
}
