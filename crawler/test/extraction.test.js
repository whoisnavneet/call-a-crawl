import assert from 'node:assert/strict';
import test from 'node:test';
import { Store } from '../dist/core/store.js';
import { CrawlManager } from '../dist/core/manager.js';
import { buildServer } from '../dist/server.js';
import { scrapeUrl } from '../dist/core/scraper.js';

const url = 'https://1.1.1.1/';
const html = `<html lang="en"><head><title>Shop</title><meta name="theme-color" content="#abc">
<style>p { color: #123456; font-family: Arial; }</style>
<script type="application/ld+json">{"@type":"Product","name":"Tea","offers":{"price":12,"priceCurrency":"INR"},"image":["/tea.jpg","/tea.jpg"],"hasVariant":[{"name":"Green"}]}</script>
</head><body><header>Contact sales@example.org</header><main>
<h1>Welcome</h1><p>Teh shop shop opens now. ${'Item description. '.repeat(40)}</p>
<a href="mailto:SALES%40example.org?subject=test">Mail</a><a href="tel:+1-202-555-0100">Phone</a>
<div>+1 (202) 555-0100</div><a href="/buy">Buy tea</a><img src="/tea.jpg" width="120">
<p class="price">12</p><input><script>let x="hidden@example.org"</script></main></body></html>`;

function fixture(t) {
    const store = new Store(':memory:');
    const manager = new CrawlManager(store);
    const app = buildServer(manager);
    t.after(async () => { await manager.stopAll(); await app.close(); store.close(); });
    const send = (path, payload) => app.inject({ method:payload ? 'POST':'GET', url:'/api/'+path,
        headers:{host:'localhost'}, payload });
    return { store, manager, send };
}

test('REST combines deterministic formats and deduplicates contacts', async t => {
    const { send } = fixture(t);
    const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(html,{headers:{'content-type':'text/html'}}));
    const res = await send('scrape', {url, formats:[
        'rawHtml','rawBase64','html','emails','phoneNumbers','product','branding','json','accessibility','proofread',
        {type:'links', includeText:true}, {type:'images', detailed:true},
        {type:'markdown',includeLinks:false,includeImages:false},
        {type:'parse',rules:[{name:'price',selector:'.price'},{name:'source',selector:'img',type:'attribute',attribute:'src'}]},
    ]});
    assert.equal(res.statusCode,200,res.payload.slice(0,100));
    const {data} = res.json();
    assert.equal(fetch.mock.callCount(),1);
    assert.equal(data.rawHtml,html);
    assert.equal(Buffer.from(data.rawBase64,'base64').toString(),html);
    assert.doesNotMatch(data.markdown,/\]\(/);
    assert.match(data.markdown,/Buy tea/);
    assert.deepEqual(data.emails,['sales@example.org']);
    assert.deepEqual(data.phoneNumbers,['+12025550100']);
    assert.deepEqual(data.linksWithText,[{url:url+'buy',text:'Buy tea'}]);
    assert.equal(data.product.price,12);
    assert.equal(data.product.variants[0].title,'Green');
    assert.deepEqual(data.product.images,[url+'tea.jpg']);
    assert.equal(data.branding.themeColor,'#abc');
    assert.deepEqual(data.branding.fonts,['Arial']);
    assert.equal(data.json.title,'Shop');
    assert.deepEqual(data.parsed,{price:'12',source:'/tea.jpg'});
    assert.equal(data.imageDetails[0].width,120);
    assert.ok(data.accessibility.some(i=>i.rule==='missing-image-alt'));
    assert.deepEqual(data.proofread.map(i=>i.rule),['spelling','repeated-word']);
    assert.equal(data.metadata,undefined);
});

test('invalid options, private URLs and unrequested formats never trigger a fetch', async t => {
    const fetch = t.mock.method(globalThis,'fetch',async()=>{ throw Error('unexpected request'); });
    for (const formats of [[], ['summary'], ['query'], ['markdown','markdown'], ['parse'],
        [{type:'parse',rules:[{name:'x',selector:'div',regex:'bad'}]}],
        [{type:'network',urls:['https://other.org/']}], [{type:'screenshot',quality:10}]])
        assert.equal((await scrapeUrl({url,formats})).success,false);
    assert.equal((await scrapeUrl({url:'https://localhost/'})).success,false);
    assert.equal(fetch.mock.callCount(),0);
});

test('Base64 preserves binary data, rejects oversized bodies and access restrictions',async t=>{
    const bytes = Buffer.from([0,255,128,1]);
    const responses = [new Response(bytes),new Response(Buffer.alloc(4194305)),new Response(bytes,{status:403})];
    t.mock.method(globalThis,'fetch',async()=>responses.shift());
    const run = () => scrapeUrl({url,formats:['rawBase64']});
    assert.deepEqual((await run()).data,{rawBase64:bytes.toString('base64')});
    assert.match((await run()).error,/4 MiB/);
    assert.equal((await run()).statusCode,403);
});

test('segment filters, stable CSV columns and same-length content changes', async t => {
    const {send,store} = fixture(t);
    for (const id of ['old','new']) {
        store.createCrawl(id,{startUrl:url},'completed');
        for (const path of ['news/story','other/file']) store.savePage(id,{
            url:url+path,depth:1,statusCode:200,outcome:'success',fetchMethod:'http',fallbackReason:null,
            title:'Title',wordCount:2,markdown:path.startsWith('news') ? id+' text':'fixed text',
        });
    }
    assert.equal(store.compareCrawls('old','new').summary.contentChangedCount,1);
    const rows = (await send('crawls/new/segments?search=NEW')).json().segments;
    assert.equal(rows.length,1);
    assert.equal(rows[0].segment,'/news');
    assert.match((await send('crawls/new/segments?group=status&format=csv')).payload,/new,status,200,2,2,0,4,0/);
    assert.equal((await send('crawls/new/segments?group=bad')).statusCode,400);
    assert.equal((await send('crawls/missing/segments')).statusCode,404);
});

test('Basic profile stays local, rejects other origins and stops at cross-origin redirects', async t=>{
    const {manager,store} = fixture(t);
    const old = process.env;
    process.env = {...old,CAC_BASIC_ORIGIN:new URL(url).origin,CAC_BASIC_AUTH:'fixture:only'};
    t.after(()=>{process.env=old;});
    const requests = [];
    t.mock.method(globalThis,'fetch',async (target,opts)=>{
        requests.push([target,opts.headers.authorization]);
        return target.endsWith('robots.txt') ? new Response('User-agent: *\nAllow: /')
            : new Response(null,{status:302,headers:{location:'https://1.1.1.1:8443/other'}});
    });
    await assert.rejects(manager.start({startUrl:'https://8.8.8.8/'},[],true),/configure/i);
    const id = await manager.start({startUrl:url,maxPages:1},[],true);
    await manager.running.get(id).done;
    assert.deepEqual(requests.map(([target])=>target),[url+'robots.txt',url]);
    assert.ok(requests.every(([,auth])=>auth==='Basic '+Buffer.from('fixture:only').toString('base64')));
    assert.ok(!JSON.stringify(store.getCrawl(id)).includes('fixture:only'));
    assert.ok(!JSON.stringify(store.getPage(id,url)).includes(requests[0][1]));
});

test('opt-in site checks feed audit findings and do not merge different same-length text', async t => {
    const {store,manager,send} = fixture(t);
    t.mock.method(globalThis,'fetch',async target => {
        const path = new URL(target).pathname;
        if (path.includes('.')) return new Response('',{status:404});
        const body = path === '/' ? html : html.replace('Item description','More description');
        return new Response(body,{headers:{'content-type':'text/html'}});
    });
    const result = await send('crawls',{startUrl:url,reviewPages:true,maxPages:2,maxDepth:1});
    assert.equal(result.statusCode,201);
    const {id} = result.json();
    await manager.running.get(id).done;
    const issues = store.getAuditFindings(id).map(f => f.issueId);
    assert.ok(issues.includes('REVIEW_COPY'));
    assert.ok(issues.includes('REVIEW_ACCESSIBILITY'));
    assert.ok(!issues.includes('SEO_DUPLICATE_CONTENT'));
    assert.equal(store.allPages(id).length,2);
});
