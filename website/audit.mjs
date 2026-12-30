import {load} from '../crawler/node_modules/cheerio/dist/esm/index.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const base='https://crawl.webline.cloud';
const data={};
for(const [,loc] of fs.readFileSync('public/sitemap.xml','utf8').matchAll(/<loc>(.*?)<\/loc>/g)){
 const path=new URL(loc).pathname;
 const html=fs.readFileSync('public'+path+'index.html','utf8'),$=load(html);
 const issues=[];
 if($('h1').length!==1||!$('title').text()||!$('meta[name=description]').attr('content')||$('link[rel=canonical]').attr('href')!==loc||$('meta[name=robots]').attr('content')?.includes('noindex'))issues.push('metadata');
 const schemas=$('script[type="application/ld+json"]').toArray().flatMap(e=>JSON.parse($(e).html())['@graph']);
 if(!schemas.some(x=>x['@type']==='WebPage'))issues.push('WebPage');
 if($('img:not([alt])').length)issues.push('missing alt');
 const links=$('a[href],script[src],img[src],link[rel=stylesheet]').toArray().map(e=>$(e).attr('href')||$(e).attr('src'));
 data[path]={title:$('title').text(),description:$('meta[name=description]').attr('content'),bytes:Buffer.byteLength(html),buttons:$('button').length,forms:$('form:not([method=dialog])').length,ids:$('[id]').map((_,e)=>e.attribs.id).get(),links,issues};
}
for(const [p,d] of Object.entries(data)){
 for(const link of d.links){
 const u=new URL(link,base+p);
 if(u.origin!==base)continue;
 if(!data[u.pathname]&&!fs.existsSync('public'+u.pathname))d.issues.push('missing '+link);
 if(u.hash&&data[u.pathname]&&!data[u.pathname].ids.includes(u.hash.slice(1)))d.issues.push('anchor '+link);
 }
 for(const k of ['title','description'])if(Object.values(data).filter(x=>x[k]===d[k]).length>1)d.issues.push(k);
 if(d.issues.length)console.log(p,d.issues.slice(0,4));
}
console.log('pages',Object.keys(data).length,...['buttons','forms','bytes'].map(k=>k+': '+Object.values(data).reduce((s,d)=>s+d[k],0)));
if(process.argv.includes('--check'))assert.ok(Object.values(data).every(d=>!d.issues.length));
