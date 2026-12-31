import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { load } from 'cheerio';
import { Store } from '../dist/core/store.js';
import { CrawlManager } from '../dist/core/manager.js';
import { buildServer } from '../dist/server.js';
import { catalog } from '../dist/core/catalog.js';
import { sessionFor } from '../dist/core/form-session.js';
import { grammar } from '../dist/core/page-audit.js';
import { formatsFor } from '../dist/core/formats.js';
import { refresh } from '../dist/sheets.js';

function fixture(t) {
    const store = new Store(':memory:');
    const manager = new CrawlManager(store);
    const app = buildServer(manager);
    t.after(async()=>{await manager.stopAll();await app.close();store.close();});
    const seed = 'https://example.org/';
    store.createCrawl('one',{startUrl:seed},'completed');
    store.createCrawl('two',{startUrl:seed},'running');
    store.createCrawl('other',{startUrl:'https://example.net/'},'completed');
    for (const [path,markdown] of [['store/a','blue tea for a sunny morning'],['store/b','Blue tea for a sunny morning!'],['other','totally different cups of tea here']]) {
        store.db.prepare("INSERT INTO pages(crawl_id,url,depth,status_code,outcome,fetch_method,data) VALUES('one',?,1,200,'success','http',?)")
            .run(seed+path,JSON.stringify({markdown,wordCount:6,durationMs:80}));
    }
    const send=(path,payload,method=payload?'POST':'GET')=>app.inject({method,url:'/api/'+path,headers:{host:'localhost'},payload});
    return {send,db:store.db};
}

test('profiles apply to CSV and dashboards, clusters compare normalized copy',async t=>{
    const {send}=fixture(t);
    const p={name:'store',urlPattern:'/store/',status:'2xx',maxDepth:1};
    assert.equal((await send('segment-profiles',{...p,urlPattern:'('})).statusCode,400);
    assert.equal((await send('segment-profiles',p)).statusCode,200);
    assert.equal((await send('segment-profiles')).json().profiles.length,1);
    assert.match((await send('crawls/one/segments?profile=store&format=csv')).payload,/store,2,2,0,12,160/);
    const trend=(await send('crawls/one/dashboard',{profile:'store'})).json();
    assert.equal(trend.length,1);
    assert.equal(trend[0].pages,2);
    const result=(await send('crawls/one/clusters',{})).json();
    assert.equal(result.groups.length,1);
    assert.equal(result.groups[0].matches[0].percent,100);
    assert.equal((await send('crawls/one/clusters',{limit:501})).statusCode,400);
    assert.equal((await send('segment-profiles/store',undefined,'DELETE')).statusCode,200);
    assert.equal((await send('crawls/one/segments?profile=store')).statusCode,400);
});

test('network metadata filters combine and omit query strings',async t=>{
    const {db,send}=fixture(t);
    db.exec("INSERT INTO network_logs(crawl_id,timestamp,method,url,status_code,resource_type,engine,duration_ms,size_bytes,content_type,outcome) VALUES ('one','today','GET','https://example.org/foo?private=1',200,'xhr','browser',530,400,'application/json','success')");
    const q={host:'example.org',method:'get',status:'2xx',type:'xhr',mime:'json',minMs:500,minBytes:400};
    const response=await send('crawls/one/traffic',q);
    assert.equal(response.json().rows[0].url,'https://example.org/foo');
    assert.equal((await send('crawls/one/traffic',{...q,minMs:531})).json().total,0);
    assert.equal((await send('crawls/one/traffic',{host:"' OR 1=1"})).statusCode,400);
});

test('sheet refresh writes only aggregate fields in one bounded request',async t=>{
    const {db}=fixture(t);
    const config={sheet:'exampleSpreadsheet123',tab:'0',crawl:'one'};
    let request;
    const link=await refresh(db,config,{request:async r=>{request=r;}});
    assert.match(link,/ds.connector=googleSheets/);
    assert.equal(request.data.requests[0].updateCells.rows.length,2);
    assert.equal(request.data.requests[0].updateCells.range.endRowIndex,13);
    assert.doesNotMatch(JSON.stringify(request),/example.org|sunny|crawlId/);
    await assert.rejects(refresh(db,{...config,sheet:'../bad'},{}));
});

test('product groups resolve offers and variant references in JSON-LD',()=>{
    const [item]=catalog([{'@type':'ProductGroup','@id':'#tea',hasVariant:{'@id':'#blue'}},
        {'@type':'Product','@id':'#blue',isVariantOf:{'@id':'#tea'},color:'blue',offers:[{'@id':'#sale'},{price:4}]},
        {'@type':'Offer','@id':'#sale',price:3,priceCurrency:'INR'}],'https://example.org/');
    assert.equal(item.variants.length,1);
    assert.equal(item.variants[0].price,3);
    assert.equal(item.variants[0].offers.length,2);
});

test('form state is single-origin, short-lived, and unavailable without explicit local header',async t=>{
    const dir=mkdtempSync(join(tmpdir(),'cac-test-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const file=join(dir,'private.json');
    const url='https://example.org/orders';
    const env={CAC_FORM_STATE:file,CAC_FORM_ORIGIN:'https://example.org',CAC_FORM_URLS:url};
    writeFileSync(file,JSON.stringify({cookies:[{domain:'example.org',expires:-1},{domain:'other.org',expires:-1}]}),{mode:0o600});
    assert.equal(sessionFor(url,env).cookies.length,1);
    assert.throws(()=>sessionFor(url+'?bad',env));
    assert.throws(()=>sessionFor('https://other.org/orders',env));
    utimesSync(file,100,100);
    assert.throws(()=>sessionFor(url,env));
    const {send}=fixture(t);
    assert.equal((await send('scrape',{url,useFormSession:true})).statusCode,403);
});

test('local LanguageTool chunks visible text, excludes scripts and maps suggestions',async t=>{
    assert.throws(()=>formatsFor([{type:'mobile',devices:['unknown']}]));
    assert.throws(()=>formatsFor([{type:'grammar',language:'../en'}]));
    t.mock.method(globalThis,'fetch',async(url,opts)=>{
        assert.equal(url,'http://127.0.0.1:8081/v2/check');
        assert.equal(opts.redirect,'error');
        assert.ok(!opts.body.get('text').includes('secret'));
        return Response.json({matches:[{offset:0,length:3,rule:{id:'spell'},replacements:[{value:'the'}]}]});
    });
    const result=await grammar(load('<script>secret</script><p>'+'teh '.repeat(3000)+'</p>'),'en-US');
    assert.equal(result.issues.length,2);
    assert.equal(result.issues[1].offset,10000);
    assert.deepEqual(result.issues[0].suggestions,['the']);
});
