import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../dist/core/store.js';
import { runTechnicalAudit } from '../dist/core/auditor.js';

const root = 'https://example.org/';
function fixture(t) {
    const db = new Store(':memory:');
    t.after(() => db.close());
    db.createCrawl('a', { startUrl: root }, 'completed');
    return db;
}
function page(path, extra = {}) {
    return { url: root + path, depth: 1, statusCode: 200, outcome: 'success',
        fetchMethod: 'http', fallbackReason: null, h1: ['Éclair'], wordCount: 300, ...extra };
}
test('bounded listings preserve ties, Unicode, filters, counts and complete selected records', t => {
    const db = fixture(t);
    for (const name of ['z','a','b']) db.savePage('a',page(name,{markdown:name}));
    db.savePage('a',page('c',{statusCode:404}));
    db.allPages = () => assert.fail('materialized every page');
    const rows = db.queryPages('a',{statusCategory:'2xx',depth:1,offset:1,limit:1});
    assert.deepEqual([rows.total,rows.filtered,rows.pages[0].markdown],[4,3,'a']);
    assert.equal(db.queryPages('a',{search:'éCL',sortBy:'url',sortOrder:'desc'}).pages[0].markdown,'z');
    db.saveAuditFindings('a',runTechnicalAudit(db,'a'));
    const summary = db.getAuditSummary('a');
    assert.equal(summary.bySeverity.critical,1);
    assert.equal(summary.totalFindings, db.getAuditFindings('a').length);
});

import { CrawlEngine } from '../dist/core/engine.js';
import { scopeFilter } from '../dist/core/url.js';
import { httpFetch } from '../dist/core/fetchers.js';
import { gzipSync } from 'node:zlib';

async function crawlFixture(t, extra, html) {
    const db = fixture(t);
    const requests = [];
    const opts = {startUrl:root, userAgent:'Test', maxPages:8, maxDepth:2, concurrency:2,
        respectRobots:true,minJitterMs:0,maxJitterMs:0,...extra};
    t.mock.method(globalThis,'fetch',async url => {
        requests.push(url);
        if (url.endsWith('robots.txt')) return new Response('User-agent: *\nDisallow: /blocked');
        if (url.endsWith('sitemap.xml')) return new Response(gzipSync('<urlset>' +
            ['listed','blocked','skip'].map(x=>'<url><loc>'+root+x+'</loc></url>').join('')+'</urlset>'));
        if (url.endsWith('sitemap_index.xml')) return new Response('<html>no</html>');
        return new Response(html + '<main><p>'+'Useful web content. '.repeat(60)+'</p></main>',
            {headers:{'content-type':'text/html','x-robots-tag':'noindex'}});
    });
    db.enqueue('a',root,0,8);
    await new CrawlEngine(db,'a',opts,()=>null).run();
    return {db,requests};
}
test('compressed sitemap membership survives filtering and robots exclusions',async t=>{
    assert.throws(()=>scopeFilter({includePattern:'['}),/Invalid/);
    const {db,requests}=await crawlFixture(t,{includePattern:'/listed|/skip|/blocked',excludePattern:'skip'},'<a href="/other">Other</a>');
    assert.equal(db.one('SELECT count(*) n FROM sitemap_entries').n,3);
    assert.equal(db.allPages('a').length,2);
    assert.ok(requests.includes(root+'listed'));
    assert.equal(db.getPage('a',root).xRobotsTag,'noindex');
});
for (const config of [{listOnly:true},{maxDepth:0}])
    test('no sitemap or link expansion with '+JSON.stringify(config),async t=>{
        const {db,requests}=await crawlFixture(t,config,'<a href="/linked">Link</a>');
        assert.equal(db.allPages('a').length,1);
        assert.ok(!requests.some(x=>x.endsWith('.xml')));
    });
test('redirect cycles terminate before refetching a URL',async t=>{
    t.mock.method(globalThis,'fetch',async url=>new Response(null,{status:301,headers:{location:url===root?'/two':'/#top'}}));
    const result=await httpFetch(root,root,'Test');
    assert.equal(result.error,'Redirect loop');
    assert.equal(result.redirectChain.length,2);
});

import { indexability } from '../dist/core/auditor.js';
test('audit reads source, head and JSON-LD before cleanup and distinguishes bot directives',async t=>{
    const {db}=await crawlFixture(t,{excludePattern:"skip",customRules:[{name:'marker',type:'source',regex:'data-id="[0-9]+"'}]},
        '<title>One</title><title>Two</title><link rel="canonical" href="mailto:x">' +
        '<link rel="alternate" hreflang="en_UK" href="/listed"><link rel="next" href="/">' +
        '<script type="application/ld+json">{</script><script type="application/ld+json">{"@type":"Product"}</script>'+
        '<h1 data-id="123">Top</h1><h3>Nested</h3><a href="/listed">Click here</a>');
    const p=db.getPage('a',root);
    assert.equal(p.customFields.marker,'data-id="123"');
    assert.deepEqual(p.seo.schemaTypes,['Product']);
    assert.equal(indexability(p),'noindex');
    assert.equal(indexability(page('',{xRobotsTag:'googlebot: noindex'})),'candidate');
    assert.equal(indexability(page('',{robots:'none'})),'noindex');
    const ids=db.getAuditFindings('a').map(f=>f.issueId);
    for (const key of ['SEO_INDEX_NOINDEX','CANONICAL_INVALID','HEADING_LEVEL_SKIP','HREFLANG_REVIEW',
        'HREFLANG_SELF_MISSING','PAGINATION_TARGET','JSON_LD_SYNTAX','REPEATED_METADATA','SITEMAP_COVERAGE',
        'SITEMAP_TARGET_REVIEW','GENERIC_ANCHOR','SINGLE_INLINK']) assert.ok(ids.includes(key),key);
});
test('self links do not hide orphans, redirect sources and confirmed errors are retained',t=>{
    const db=fixture(t);
    for (const p of [page(''),page('alone'),page('via',{finalUrl:root,redirectChain:[{status:301}]}),
        page('bad',{statusCode:404}),page('loop',{statusCode:null,errorCode:'ERR_REDIRECT_LOOP'}),
        page('outside',{url:'https://outside.example/',statusCode:410})]) db.savePage('a',p);
    db.addLinks('a',root,[root+'via',root+'bad'],['https://outside.example/','https://unknown.example/']);
    db.addLinks('a',root+'alone',[root+'alone'],[]);
    const rows=runTechnicalAudit(db,'a');
    assert.ok(rows.some(f=>f.issueId==='SEO_ORPHAN_PAGE'&&f.targetUrl===root+'alone'));
    for (const key of ['SEO_BROKEN_INTERNAL_LINK','SEO_BROKEN_EXTERNAL_LINK','INTERNAL_REDIRECT','REDIRECT_LOOP'])
        assert.equal(rows.filter(f=>f.issueId===key).length,1,key);
});

import { comparePages, history } from '../dist/core/research.js';
test('compare link swaps, schema and indexability across staging while preserving absolute mode',t=>{
    const db=fixture(t);
    const live='https://live.example/';
    db.createCrawl('b',{startUrl:live},'completed');
    db.savePage('a',page('',{canonical:root,seo:{schemaHash:'one'}}));
    db.savePage('b',page('',{url:live,canonical:live,seo:{schemaHash:'two'},xRobotsTag:'noindex'}));
    db.addLinks('a',root,[root+'keep',root+'lost'],[]);
    db.addLinks('b',live,[live+'keep',live+'new'],[]);
    assert.equal(comparePages(db.db,'b',{baseline:'a'}).counts.added,1);
    const diff=comparePages(db.db,'b',{baseline:'a',alignOrigins:true}).changes[0];
    assert.deepEqual(diff.modified.destinations.removed,[live+'lost']);
    assert.deepEqual(diff.modified.destinations.added,[live+'new']);
    assert.deepEqual(diff.modified.indexability,['candidate','noindex']);
    assert.deepEqual(diff.modified.structuredData,['one','two']);
    assert.equal(diff.modified.canonical,undefined);
    assert.equal(history(db.db,'b')[0].healthScore,db.getAuditSummary('b').healthScore);
});

import { CrawlManager } from '../dist/core/manager.js';
import { buildServer } from '../dist/server.js';
test('profile whitelist, bounded table views, 3+ filter and complete legacy response',async t=>{
    const db=fixture(t);
    const app=buildServer(new CrawlManager(db));
    t.after(()=>app.close());
    const headers={host:'localhost'};
    const post=payload=>app.inject({method:'POST',url:'/api/crawl-profiles',headers,payload});
    const saved=await post({name:'Shop',settings:{maxDepth:'4',authorization:'private',url:'private'},
        rules:[{name:'price',selector:'em',password:'private'}]});
    assert.equal(saved.statusCode,200);
    assert.doesNotMatch(saved.payload,/private/);
    assert.equal((await post({name:'Shop',remove:true})).json().profiles.length,0);
    for (let i=0;i<125;i++) db.savePage('a',page(String(i),{depth:i%5,markdown:'Body'}));
    const query=async q=>(await app.inject({url:'/api/crawls/a?'+q,headers})).json();
    const data=await query('view=table&minDepth=3&offset=20&limit=10');
    assert.equal(data.filtered,50);
    assert.equal(data.pages.length,10);
    assert.equal(data.pages[0].markdown,undefined);
    assert.equal((await query('limit=1')).pages[0].markdown,'Body');
});

import { buildBundle, importBundle, exportCrawl, auditToExcelXml } from '../dist/core/exporters.js';
import { generateHtmlReport } from '../dist/core/report.js';
test('branded executive report escapes input, prioritizes critical issues and explains fixes',t=>{
    const db=fixture(t);
    db.createCrawl('old',{startUrl:root},'completed');
    db.savePage('a',page(''));
    db.saveAuditFindings('a',Array.from({length:12},(_,i)=>({targetUrl:root+i,issueId:i===11?'SEO_BROKEN_PAGE_4XX':'SEO_TITLE_MISSING',
        category:'content',severity:i===11?'critical':'low',confidence:1,recommendation:'Correct the page'})));
    const report=generateHtmlReport(db,'a',{client:'<Client>',template:'brief',baseline:'old'});
    assert.match(report,/&lt;Client&gt;/);
    assert.ok(report.includes('Report generated with v'+JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version));
    assert.match(report,/Showing top 10 of 12/);
    assert.ok(report.indexOf('SEO_BROKEN_PAGE_4XX')<report.indexOf('SEO_TITLE_MISSING'));
    assert.match(report,/12 new/);
    assert.match(report,/Open the recorded destination/);
    assert.match(exportCrawl(db,'a','audit-csv').body,/impact,verify/);
    assert.match(auditToExcelXml(db.getAuditFindings('a')),/Open the recorded destination/);
});
test('sitemap entries round-trip and legacy bundles remain readable',t=>{
    const db=fixture(t);
    db.run('INSERT INTO sitemap_entries VALUES (?,?)','a',root);
    const data=buildBundle(db,'a');
    const restore=()=>importBundle(db,Buffer.from(JSON.stringify(data)));
    const id=restore();
    assert.equal(db.one('SELECT url FROM sitemap_entries WHERE crawl_id=?',id).url,root);
    delete data.sitemapUrls;
    assert.ok(restore());
    db.deleteCrawl(id);
    assert.equal(db.one('SELECT count(*) n FROM sitemap_entries').n,1);
});

test('interrupted work reuses queue, replaces stale child rows and preserves completed pages',async t=>{
    const db=new Store(':memory:');
    t.after(()=>db.close());
    db.createCrawl('a',{startUrl:root,maxPages:2,maxDepth:1,listOnly:true,concurrency:1,
        respectRobots:true,userAgent:'Test',minJitterMs:0,maxJitterMs:0},'running');
    db.enqueue('a',root,0,2);
    db.enqueue('a',root+'p',1,2);
    db.savePage('a',page('',{title:'Preserved'}));
    db.markDone('a',root);
    assert.equal(db.claim('a').url,root+'p');
    db.addLinks('a',root+'p',[root+'old'],[]);
    db.run("INSERT INTO assets(crawl_id,page_url,url,asset_type,is_internal) VALUES (?,?,?,?,1)",'a',root+'p',root+'old','image');
    t.mock.method(globalThis,'fetch',async url=>url.endsWith('robots.txt') ? new Response('',{status:404}) :
        new Response('<main><h1>Recovered</h1><img src="/new"><p>'+'test '.repeat(150)+'</p></main>',
            {headers:{'content-type':'text/html'}}));
    const manager=new CrawlManager(db,{allowPrivateNetwork:true,makeBrowser:()=>null});
    assert.equal(db.getCrawl('a').state,'interrupted');
    await manager.resume('a');
    await manager.waitFor('a');
    assert.equal(db.getCrawl('a').state,'completed');
    assert.equal(db.getPage('a',root).title,'Preserved');
    assert.equal(db.pendingCount('a'),0);
    assert.deepEqual(db.all('SELECT url FROM assets').map(r=>r.url),[root+'new']);
    assert.equal(db.allLinks('a').length,0);
});

import { defaultInstanceLabel } from '../dist/instance.js';
import { parseRobots } from '../dist/core/robots.js';
import { isLikelyJsShell } from '../dist/core/extract.js';
import { externalObservations } from '../dist/core/research.js';
import { negotiationHeaders } from '../dist/core/url.js';

test('first run label stays within setup limits on long and unusual hostnames',()=>{
    assert.equal(defaultInstanceLabel('mac/runner!'),'mac-runner-');
    assert.equal(defaultInstanceLabel('host'.repeat(25)).length,64);
    assert.ok(defaultInstanceLabel(' '));
});
test('equally specific robots groups combine, warnings surface, scripts still trigger rendering',()=>{
    const rules=parseRobots('bad\nUser-agent: *\nDisallow: /\nUser-agent: Test\nDisallow: /a\nUser-agent: Test\nDisallow: /b\nAllow: /b/open','Test');
    assert.equal(rules.allowed(root+'a'),false);
    assert.equal(rules.allowed(root+'b'),false);
    assert.equal(rules.allowed(root+'b/open'),true);
    assert.equal(rules.allowed(root+'other'),true);
    assert.equal(rules.warnings.length,1);
    assert.equal(isLikelyJsShell('<main>Plain</main>'),false);
    assert.equal(isLikelyJsShell('<div id="root"></div><script src="app.js"></script>'),true);
});
test('external evidence stays within the selected snapshot and distinguishes unknown',t=>{
    const db=fixture(t);
    db.createCrawl('b',{startUrl:'https://outside.example/'},'completed');
    db.savePage('b',page('',{url:'https://outside.example/',statusCode:404}));
    db.addLinks('a',root,[],['https://outside.example/','https://other.example/']);
    const result=externalObservations(db.db,'a',{baseline:'b'});
    assert.deepEqual([result.total,result.observed,result.errors],[2,1,1]);
    assert.equal(result.links[0].source,root);
    assert.equal(result.links[1].status,null);
});
test('reject secret and malformed headers and restrict negotiation to original host',async t=>{
    for (const fields of [{Cookie:'x'},{Authorization:'x'},{Accept:'x\r\ny'}])
        assert.throws(()=>negotiationHeaders(fields));
    const db=fixture(t);
    const headers=[];
    t.mock.method(globalThis,'fetch',async (url,opts)=>{
        headers.push(opts.headers['accept-language']);
        return new Response('ok');
    });
    const engine=new CrawlEngine(db,'a',{startUrl:root,userAgent:'Test',requestHeaders:{'Accept-Language':'en-IN'}});
    await engine.fetchDocument(root);
    await engine.fetchDocument('https://www.example.org/');
    assert.deepEqual(headers,['en-IN',undefined]);
});

test('streamed REST downloads match the legacy payload over multiple batches',async t=>{
    const db=fixture(t);
    const app=buildServer(new CrawlManager(db));
    t.after(()=>app.close());
    for (const size of [0,19]) {
        for (let i=0;i<size;i++)
            db.savePage('a',page(String(i),{title:'=SUM(1,2)',attempts:[],markdown:'हिन्दी\n"quoted"'}));
        for (const format of ['csv','json','jsonl']) {
            const expected=exportCrawl(db,'a',format).body;
            const response=await app.inject({url:'/api/crawls/a/export?format='+format,headers:{host:'localhost'}});
            assert.equal(response.statusCode,200);
            if (format==='json') assert.deepEqual(response.json(),JSON.parse(expected));
            else assert.equal(response.payload,expected);
        }
    }
});

test('bulk metadata rules reuse parsed markup, preserve variants and survive CSV export',async t=>{
    const customRules=['products','jsonld','opengraph'].map(type=>({type,name:type}));
    const {db}=await crawlFixture(t,{listOnly:true,customRules},
        '<meta property="og:title" content="The shop"><script type="application/ld+json">'+
        JSON.stringify({'@type':'ProductGroup',name:'Hat',hasVariant:[{'@type':'Product',sku:'red'}]})+'</script>');
    const fields=db.getPage('a',root).customFields;
    assert.equal(fields.products[0].variants[0].sku,'red');
    assert.equal(fields.jsonld[0].name,'Hat');
    assert.equal(fields.opengraph.ogTitle,'The shop');
    assert.match(exportCrawl(db,'a','csv').body,/The shop/);
});
