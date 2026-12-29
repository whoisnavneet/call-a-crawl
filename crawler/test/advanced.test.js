import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { Store } from '../dist/core/store.js';
import { CrawlManager } from '../dist/core/manager.js';
import { buildServer } from '../dist/server.js';
import { scrapeUrl } from '../dist/core/scraper.js';
import { enrichImages } from '../dist/core/image-inspection.js';
import { Captures, screenshotBatch } from '../dist/core/screenshots.js';
import { BrowserPool } from '../dist/core/browser-pool.js';
const url='https://1.1.1.1/';
const html='<title>Inventory</title><h1>Tea</h1><article><b>Green</b><i>10</i></article><article><b>Black</b><i>12</i></article>'+
    '<a href="tel:+442079460018">London</a><p>020 7946 0018</p><p>+1 000 000 0000</p>';

test('ordered Markdown negotiation, fallback, validated phones, typed nested output',async t=>{
    const fetch=t.mock.method(globalThis,'fetch',async (_,opts)=>opts.headers.accept==='text/markdown'
        ? new Response('# Source',{headers:{'content-type':'text/markdown'}})
        : new Response(html,{headers:{'content-type':'text/html'}}));
    const md={type:'markdown',sourcePreference:['markdown-direct','html-conversion']};
    assert.deepEqual((await scrapeUrl({url,formats:[md]})).data,{markdown:'# Source'});
    assert.equal(fetch.mock.callCount(),1);
    const schema={type:'object',properties:{title:{type:'string',selector:'h1'},
        items:{type:'array',selector:'article',items:{type:'object',properties:{
            name:{type:'string',selector:'b'},price:{type:'integer',selector:'i'}
        },required:['price']}}}};
    const res = await scrapeUrl({url,formats:[md,'metadata',{type:'phoneNumbers',defaultCountry:'GB'},{type:'json',schema}]});
    assert.ok(res.success,res.error);
    assert.equal(res.data.metadata.markdownSource,'markdown-direct');
    assert.deepEqual(res.data.phoneNumbers,['+442079460018']);
    assert.equal(res.data.phoneDetails[0].country,'GB');
    assert.deepEqual(res.data.json,{title:'Tea',items:[{name:'Green',price:10},{name:'Black',price:12}]});
    fetch.mock.mockImplementation(async()=>new Response(html,{headers:{'content-type':'text/html'}}));
    assert.equal((await scrapeUrl({url,formats:[md,'metadata']})).data.metadata.markdownSource,'html-conversion');
    schema.required=['missing'];
    assert.equal((await scrapeUrl({url,formats:[{type:'json',schema}]})).success,false);
    assert.equal((await scrapeUrl({url,formats:[{type:'phoneNumbers',defaultCountry:'ZZ'}]})).success,false);
});

test('image inspection measures source dimensions, groups re-encoded pixels and preserves failed rows',async()=>{
    const raster = (color,w) => sharp({create:{width:w,height:w,channels:3,background:color}});
    const files = [await raster('red',90).png().toBuffer(),await raster('red',120).jpeg().toBuffer(),
        await raster('green',90).png().toBuffer(),Buffer.from('bad')];
    const data={imageDetails:files.map((_,i)=>({url:url+i}))};
    await enrichImages(data,{dedupe:'visual',enrich:['file','dimensions','classification']},undefined,
        async ({id})=>({body:files[id-1]}));
    assert.equal(data.imageDetails[0].dimensions.width,90);
    assert.equal(data.imageDetails[1].file.format,'jpeg');
    assert.equal(data.imageDetails[1].duplicateOf,url+'0');
    assert.equal(data.imageDetails[2].classification,'square');
    assert.ok(data.imageDetails[3].skipped);
    assert.deepEqual(data.images,[url+'0',url+'2',url+'3']);
});

function fixture(t) {
    const store=new Store(':memory:');
    const app=buildServer(new CrawlManager(store));
    t.after(async()=>{await app.close();store.close();});
    for(const id of ['before','after']){
        store.createCrawl(id,{startUrl:url},'completed');
        for(const slug of ['shop','page'])store.savePage(id,{url:url+slug,depth:1,statusCode:slug==='shop'?200:404,
            outcome:'success',fetchMethod:'http',fallbackReason:null,title:'Product '+slug,
            wordCount:2,markdown:slug==='shop'?id+' text':'same words'});
    }
    return {store,post:(route,payload)=>app.inject({method:'POST',url:'/api/crawls/after/'+route,
        headers:{host:'localhost'},payload})};
}

test('history, bounded word changes, combined regex filters, invalid expressions',async t=>{
    const {post}=fixture(t);
    const found=await post('search',{field:'title',pattern:'^product (shop|other)$',regex:true,status:'2xx',maxDepth:1,minWords:2});
    assert.equal(found.json().total,1,found.payload);
    assert.equal((await post('search',{pattern:'[',regex:true})).statusCode,400);
    assert.equal((await post('search',{pattern:'shop',exclude:true})).json().total,1);
    assert.equal((await post('history',{})).json().length,2);
    const result=(await post('changes',{baseline:'before'})).json();
    assert.equal(result.counts.changed,1);
    assert.equal(result.counts.unchanged,1);
    const change=(await post('changes',{baseline:'before',pageUrl:url+'shop'})).json().changes[0];
    assert.deepEqual(change.diff.map(v=>v.op),['-','+','=']);
});

test('bounded screenshot ZIP, isolated temporary links, bad clips and batch offsets',async t=>{
    const {store}=fixture(t);
    const capture = async ({url})=>url.endsWith('shop') ?
        {success:true,data:{screenshot:'data:image/png;base64,AQID'}}:{success:false};
    const {batch, files}=screenshotBatch(store.db,'after',{limit:2},null,['https://1.1.1.1'],capture);
    const zip=Buffer.concat(await Array.fromAsync(files));
    assert.ok(zip.includes('manifest.json') && zip.includes('page-3.png'));
    assert.deepEqual([batch.downloaded,batch.skipped],[1,1]);
    assert.throws(()=>screenshotBatch(store.db,'after',{limit:51}));
    assert.throws(()=>screenshotBatch(store.db,'after',{clip:{width:99,height:4,x:-1,y:0}}));
    const cache=new Captures();
    const {path}=cache.keep('data:image/png;base64,AQID',1);
    const key=path.split('/').pop();
    assert.deepEqual(cache.get(key).bytes,Buffer.from([1,2,3]));
    assert.equal(new Captures().get(key),undefined);
    cache.close();
    assert.equal(cache.get(key),undefined);
});

test('pool limits concurrency and releases an idle browser',async()=>{
    let running=0,peak=0,closed=0;
    const pool=new BrowserPool({close:async()=>{closed++;}},15);
    await Promise.all(Array.from({length:5},()=>pool.run(async()=>{
        peak=Math.max(++running,peak);
        await new Promise(ok=>setTimeout(ok,5));
        running--;
    })));
    assert.equal(peak,2);
    await new Promise(ok=>setTimeout(ok,45));
    assert.equal(closed,1);
    await pool.close();
});
