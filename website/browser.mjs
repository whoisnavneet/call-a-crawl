import {chromium} from '../crawler/node_modules/playwright/index.mjs';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const server=createServer((req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/api/status')return res.end('{"online":false}');
 if(path==='/api/download-click'){res.setHeader('content-type','application/json');return res.end('{"ok":true}');}
 try{
  res.setHeader('content-type',path.endsWith('.webp')?'image/webp':path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html');
  res.end(readFileSync('public'+path+(path.endsWith('/')?'index.html':'')));
 }catch{res.writeHead(404,{'content-type':'text/html'});res.end(readFileSync('public/404.html'))}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try{
 for(const width of [360,1366]){
  const page=await browser.newPage({viewport:{width,height:850}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://challenges.cloudflare.com/**',route=>route.abort());
  for(const path of ['/','/beta/','/beta/audit-guide/','/crawler/','/tools/','/tools/meta-tag-checker/','/tools/robots-txt-checker/','/tools/xml-sitemap-checker/','/tools/http-header-checker/','/tools/redirect-checker/','/docs/','/upgrade/','/get-started/','/about/','/privacy/','/terms/','/status/','/download/','/changelog/','/404.html','/compare/','/features/','/troubleshooting/','/case-study/','/faq/','/license/','/first-crawl/','/seo-audit-guide/','/migration-checklist/','/extraction-guide/','/crawl-planner/','/alternatives/','/contact/','/firecrawl-alternative/','/screaming-frog-alternative/','/sitemap/']){
   console.log(width,path);await page.goto(base+path);
   assert.equal(await page.locator('footer a[href="/sitemap/"]').count(),1);
   assert.equal(await page.locator('footer a[href="/license/"]').count(),1);
   if(path==='/download/'){
    const links=await page.locator('#beta a[href$=".zip"]').evaluateAll(nodes=>nodes.map(a=>a.href));
    assert.equal(new Set(links).size,6);
    assert.ok(links.every(href=>href.includes('/v0.9.3-beta.3/Call-a-Crawl-0.9.3-beta.3-')));
    assert.equal(await page.locator('#beta a[href$="SHA256SUMS.txt"]').count(),1);
   }
   if(path==='/license/'){
    const text=await page.innerText('article');
    for(const line of readFileSync('../LICENSE','utf8').split(/\r?\n/).filter(Boolean))assert.ok(text.includes(line),line);
   }
   if(path==='/sitemap/'){
    const urls=await page.locator('#site-directory a').evaluateAll(items=>items.map(a=>a.pathname));
    const xml=readFileSync('public/sitemap.xml','utf8');
    const locations=await page.evaluate(source=>{
      const doc=new DOMParser().parseFromString(source,'application/xml');
      if(doc.querySelector('parsererror')) throw Error('Invalid sitemap XML');
      return [...doc.querySelectorAll('loc')].map(el=>el.textContent);
    },xml);
    assert.equal(new Set(urls).size,urls.length);
    assert.ok(urls.includes('/docs/') && urls.includes('/download/'));
    assert.deepEqual(locations.sort(),[...urls,path].map(p=>'https://crawl.webline.cloud'+p).sort());
    assert.match(readFileSync('public/robots.txt','utf8'),/^Sitemap: https:\/\/crawl\.webline\.cloud\/sitemap\.xml$/m);
   }
   if(path==='/upgrade/'){
    assert.equal(await page.locator('.route li').count(),4);
    assert.ok(await page.evaluate(()=>[...document.querySelectorAll('.migration a[href^="#"]')].every(a=>document.getElementById(a.hash.slice(1)))));
    await page.locator('.migration summary').first().click();
    assert.equal(await page.locator('.migration details[open]').count(),1);
   }
   if(['/docs/','/get-started/','/download/','/troubleshooting/'].includes(path)){
    assert.ok(await page.locator('main a[href="/upgrade/"]').count());
   }
   assert.equal(await page.locator('h1').count(),1);
   assert.ok((await page.title()).includes('Call-a-Crawl by Webline Cloud'));
   // The portfolio domain is a requested sample, never a visible creator byline.
   if(path!=='/license/')assert.doesNotMatch(await page.innerText('body'),/Navneet Kumar|Created by/i);
   assert.doesNotMatch(await page.innerText('footer'),/whoisnavneet\.com/i);
   assert.equal(await page.locator('a[href*="whoisnavneet.com"]').count(),0);
   assert.equal(await page.getAttribute('meta[name=author]','content'),'Navneet Kumar');
   assert.ok(await page.evaluate(()=>document.querySelector('.brand small').getBoundingClientRect().top >= document.querySelector('.brand span').getBoundingClientRect().bottom-1));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path);
   const navDownload=page.locator('header nav a[href="/download/"]');
   for(const mode of ['initial','switched']){
    if(mode==='switched') await page.click('#theme');
    assert.ok(await navDownload.evaluate(a=>{
     const style=getComputedStyle(a);
     return style.backgroundColor!=='rgba(0, 0, 0, 0)' && style.backgroundColor!==style.color &&
       a.getBoundingClientRect().height>=34 && a.getBoundingClientRect().right<=innerWidth;
    }),path);
   }
   JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
   if(path==='/') {
    assert.equal(await page.locator('article a[href="/download/"]').first().innerText(),'Download free desktop app ↓');
    assert.ok(await page.isVisible('#cookie-notice'));
    await page.click('#cookie-reject');
    assert.equal(await page.evaluate(()=>localStorage.getItem('cac-cookie-choice')),'reject');
    assert.equal(await page.evaluate(()=>localStorage.getItem('theme')),null);
    await page.reload();
    assert.equal(await page.isVisible('#cookie-notice'),false);
    await page.locator('.cookie-settings').click();
    await page.click('#cookie-accept');
    assert.equal(await page.evaluate(()=>localStorage.getItem('cac-cookie-choice')),'accept');
    assert.ok(await page.evaluate(()=>localStorage.getItem('theme')));
    await page.locator('.cookie-settings').click();
    await page.click('#cookie-reject');
    for(const key of ['audit','inventory','graph']){
     await page.click('[aria-controls="preview-'+key+'"]');
     const image=page.locator('#preview-'+key+' img');
     await image.evaluate(img=>img.decode());
     assert.ok(await image.isVisible());
     assert.equal(await page.locator('.product-view:visible').count(),1);
    }
    assert.ok(await page.locator('.install').first().evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
    await page.click('#run-example');
    await page.waitForSelector('.saved-label',{timeout:5000});
    await page.getByRole('button',{name:'New scan'}).click();
    const downloadLink=page.locator('article a[href="/download/"]').first();
    await downloadLink.evaluate(a=>a.addEventListener('click',e=>e.preventDefault(),{once:true}));
    const tracked=page.waitForRequest(r=>r.url().endsWith('/api/download-click'));
    await downloadLink.click();
    assert.deepEqual((await tracked).postDataJSON(),{source:'home',kind:'download-link'});
   }
   if(path==='/download/'){
    assert.ok(await page.isVisible('#email'));
    assert.ok(await page.isVisible('#consent'));
    assert.equal(await page.isChecked('#consent'),false);
    await page.selectOption('#edition','Windows-x64-Standalone');
    await page.fill('#email','test@example.org');
    await page.click('#download .primary');
    assert.match(await page.innerText('#notice'),/consent/);
    await page.fill('#email','');
    assert.equal(await page.locator('#edition option[value$="Standalone"]').count(),5);
    await page.selectOption('#edition','Windows-x64-Standalone');
    assert.ok(await page.locator('#download').evaluate(el=>el.checkValidity()));
    await page.route('**/api/signup',route=>route.fulfill({json:{ok:true}}));
    await page.route('https://github.com/**',route=>route.fulfill({status:204}));
    await page.evaluate(()=>{window.turnstile={render:(_,opts)=>{queueMicrotask(()=>opts.callback('fixture'));return 1},remove(){}}});
    const signup=page.waitForRequest(r=>r.url().endsWith('/api/signup'));
    const zip=page.waitForRequest(r=>r.url().endsWith('/Call-a-Crawl-0.9.2-Windows-x64-Standalone.zip'));
    await page.click('#download .primary');
    assert.equal((await signup).postDataJSON().email,'');
    assert.equal((await zip).url(),'https://github.com/whoisnavneet/call-a-crawl/releases/download/v0.9.2/Call-a-Crawl-0.9.2-Windows-x64-Standalone.zip');
    await page.unrouteAll();
   }
   if(path==='/404.html'){
    assert.ok(await page.locator('.error-number').isVisible());
    const missing=await page.goto(base+'/missing-call-a-crawl-page');
    assert.equal(missing.status(),404);
    assert.ok(await page.locator('.error-number').isVisible());
    assert.equal(await page.getAttribute('meta[name=robots]','content'),'noindex');
   }
   if(path==='/docs/'){
    assert.ok(await page.locator('#api').innerText().then(t=>t.includes('targetId')&&t.includes('MCP')));
    assert.ok(await page.evaluate(()=>[...document.querySelectorAll('a[href^="#"]')].every(a=>document.getElementById(a.hash.slice(1)))));
    for(const os of ['Windows','Linux','macOS']){
     await page.locator('#systems').getByText(os,{exact:true}).click();
     assert.ok(await page.isVisible('section[data-system="'+os+'"] .command button'));
    }
    await page.click('#start a[href="#troubleshooting"]');
    await page.waitForURL(base+'/docs/#troubleshooting');
    assert.ok(await page.locator('#troubleshooting h2').first().evaluate(el=>el.getBoundingClientRect().top < innerHeight));
    assert.equal(await page.locator('#troubleshooting .issues details').count(),16);
    await page.fill('#filter','ECONNREFUSED');
    assert.equal(await page.locator('.issues details:visible').count(),1);
    await page.locator('.issues details:visible summary').click();
    assert.match(await page.innerText('.issues details[open]'),/api\/health/);
    await page.locator('.issues details:visible summary').click();
    await page.fill('#filter','Chromium');
    await page.fill('#doc-query','EADDRINUSE');
    await page.locator('#doc-results a').first().click();
    await page.waitForSelector('.issues details[open]');
    assert.match(await page.innerText('.issues details[open]'),/EADDRINUSE/);
    await page.fill('#doc-query','Windows standalone');
    assert.equal(await page.locator('#doc-results a').first().getAttribute('href'),'#install-windows');
    await page.locator('#doc-results a').first().click();
    await page.waitForSelector('[data-system="Windows"]:visible');
    assert.equal(await page.locator('#faq details').count(),29);
    assert.equal(await page.locator('#upgrade .route li').count(),4);
    assert.equal(await page.locator('#beta-mcp').count(),1);
   }
   if(path==='/features/') assert.ok(await page.locator('#comparison-automation').isVisible());
   if(path==='/case-study/') assert.ok(await page.locator('a[href="/reports/isitfree.webline.cloud.json"]').isVisible());
   if(path==='/first-crawl/'){
    await page.click('#find-site');
    await page.fill('#lookup-text','migration');
    await page.waitForSelector('#hits a[href="/migration-checklist/"]');
    await page.keyboard.press('Escape');
   }
   if(path==='/crawl-planner/'){
    await page.click('#planner button');
    assert.match(await page.innerText('#planner output'),/^600 seconds/);
   }
   if(path==='/contact/'){
    await page.fill('#inquiry textarea','Check & review <this> example');
    await page.click('#inquiry button');
    assert.match(await page.getAttribute('#draft a','href'),/^mailto:info@webline.cloud.*%26.*%3Cthis%3E/);
   }
   if(path==='/alternatives/'){
    await page.selectOption('#need','start');
    await page.selectOption('#budget','paid');
    assert.equal(await page.locator('[data-fit]:visible').count(),0);
    await page.selectOption('#budget','free');
    assert.equal(await page.locator('[data-fit]:visible').count(),1);
   }
   if(path==='/faq/'){
    await page.selectOption('#topic',{index:1});
    await page.selectOption('#order',{index:1});
    const n=await page.locator('#answers details:visible').count();
    assert.ok(n>0&&n<113);
    await page.click('#reset-q');
    const pairs=await page.locator('article details').evaluateAll(items=>items.map(item=>[item.querySelector('summary').textContent,item.querySelector('p').textContent]));
    assert.equal(pairs.length,113);
    assert.equal(new Set(pairs.map(([q])=>q)).size,pairs.length);
    await page.fill('#question','Markdown');
    assert.ok(await page.locator('#answers details:visible').count()>0);
    await page.click('#reset-q');
    assert.equal(await page.locator('#answers details:visible').count(),113);
   }
   if(path==='/compare/'){
    assert.equal(await page.locator('.matrix tbody tr').count(),11);
    for(const [key,count] of [['frog',2],['fire',2],['all',3]]){
     await page.click('[data-show="'+key+'"]');
     assert.equal(await page.locator('.matrix tbody tr:first-child td:visible').count(),count);
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    assert.equal(await page.locator('.bench meter').count(),3);
    assert.equal(await page.locator('.comparison a[href="/download/"]').count(),2);
   }
   if(path==='/docs/'||path==='/features/'){
    const shots=page.locator('.app-shot img');
    assert.equal(await shots.count(),path==='/docs/'?17:7);
    await shots.evaluateAll(images=>Promise.all(images.map(img=>{img.loading='eager';return img.decode()})));
    await page.locator('.shot-open').first().click();
    await page.click('.shot-dialog button:first-of-type');
    assert.ok(await page.isVisible('.shot-dialog .zoomed'));
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('.shot-dialog'),false);
   }
   if(path==='/'||path==='/crawler/'){
    let calls=0;
    await page.route('**/api/seo',route=>{calls++;return route.abort()});
    for(const host of ['isitfree.webline.cloud','webline.cloud','whoisnavneet.com','example.com']){
     if(!await page.locator('.examples').evaluate(el=>el.open))await page.click('.examples summary');
     await page.click('[data-host="'+host+'"]');
     await page.waitForSelector('.saved-label',{timeout:5000});
     assert.ok(await page.isVisible('.score-summary'));
     assert.match(await page.innerText('.scope-note'),/Security issues/);
     await page.click('.scope-link');
     assert.ok(await page.isVisible('#desktop-next .shot-open'));
     assert.match(await page.innerText('.scope-note'),path==='/'?/one page/:/25 pages/);
     assert.match(await page.innerText('.saved-label'),/No daily scan used/);
     await page.getByRole('button',{name:'New scan'}).click();
    }
    assert.equal(calls,0);
    await page.unrouteAll();
    await page.fill('#url','');
   }
   if(path==='/'){
    await page.click('#scan details:not(.examples) summary');
    await page.fill('#html','<title>Demo</title><h1>Hello</h1><img>');
    await page.click('[value=seo]');
    assert.match(await page.innerText('#report'),/Missing alt text on 1 of 1/);
    assert.match(await page.innerText('.download-offer'),/Want to fix these issues/);
    assert.match(await page.innerText('.scope-note'),/Security issues.*mixed content.*CSRF/);
    await page.getByRole('button',{name:/^Issues/}).click();
    const findings=await page.innerText('.view:visible');
    assert.match(findings,/Canonical URL missing/);
    assert.match(findings,/Download Call-a-Crawl for fix recommendations/);
    assert.doesNotMatch(findings,/Provide alt|Declare a canonical|Add a mobile|Summarize this page/);
    await page.getByRole('button',{name:'Overview'}).click();
    assert.match(await page.innerText('.scope-note'),/pasted HTML/);
    assert.equal(await page.getAttribute('.desktop-help img','src'),'/screens/inventory.webp');
    assert.match(await page.innerText('#report'),/Created by Navneet Kumar/);
    assert.equal(await page.getAttribute('.download-offer a','href'),'/download/');
    await page.getByRole('button',{name:'2,000-page crawl'}).click();
    assert.equal(await page.getAttribute('.desktop-help img','src'),'/screens/workspace.webp');
    assert.ok(await page.isVisible('.desktop-help a[href="/download/"]'));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const downloaded=page.waitForEvent('download');
    await page.getByRole('button',{name:'CSV ↓'}).click();
    const file=await downloaded;
    const csv=readFileSync(await file.path(),'utf8');
    assert.match(csv,/Pasted HTML/);
    assert.match(csv,/Canonical URL missing/);
    assert.doesNotMatch(csv,/Provide alt|Declare a canonical/);
    await page.evaluate(()=>{window.print=()=>{}});
    await page.getByRole('button',{name:'Print / PDF'}).click();
    await page.emulateMedia({media:'print'});
    assert.ok(await page.locator('.paper').isVisible());
    assert.equal((await page.pdf({format:'A4'})).subarray(0,5).toString(),'%PDF-');
    assert.ok(await page.locator('#report').isVisible());
    await page.emulateMedia({media:'screen'});
    await page.evaluate(()=>dispatchEvent(new Event('afterprint')));
   }
   if(path==='/get-started/'){
    for(const os of ['Windows','Linux','macOS']){
     await page.getByRole('button',{name:os,exact:true}).click();
     assert.ok(await page.isVisible('section[data-system="'+os+'"]'));
    }
   }
   if(path==='/troubleshooting/'){
    await page.fill('#filter','EADDRINUSE');
    assert.equal(await page.locator('.issues details:visible').count(),1);
   }
   if(path==='/crawler/'){
    await page.route('**/api/status',r=>r.fulfill({json:{online:true,remaining:5}}));
    await page.evaluate(()=>{window.verification=async()=> 'test-only'});
    const pageData={title:'Fixture',url:'https://example.org/',meta:{},images:0,headings:[1,0,0],status:200,words:50};
    let n=0;
    await page.route('**/api/seo',r=>{
     n++;
     const m=n===3?{url:'https://example.org/skip',error:'Restricted by robots.txt'}:{...pageData,url:pageData.url+n};
     return r.fulfill({json:{count:n,page:m,cursor:n<3?'next':null,remaining:4}});
    });
    await page.fill('#url',pageData.url);
    await page.click('[value=crawl]');
    await page.waitForSelector('.score-summary');
    assert.match(await page.innerText('.score-summary'),/2 of 3 pages analyzed/);
    assert.match(await page.innerText(".desktop-help"),/Review duplicate metadata/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.getByRole('button',{name:/^Issues/}).click();
    assert.match(await page.innerText('#report'),/duplicate title/);
    await page.getByRole('button',{name:/^Pages/}).click();
    await page.fill('input[type=search]:visible','skip');
    assert.equal(await page.locator('tbody tr:visible').count(),1);
    await page.click('.page-link:visible');
    assert.match(await page.innerText('.detail'),/Restricted by robots/);
    await page.getByRole('button',{name:'New scan'}).click();
    await page.unrouteAll();
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path);
   if(path.startsWith('/tools/') && path!=='/tools/'){
    assert.equal(await page.getAttribute('link[rel=canonical]', 'href'),'https://crawl.webline.cloud'+path);
    await page.click('#sample');
    const result=JSON.parse(await page.innerText('#result'));
    const key=path.split('/')[2];
    if(key==='meta-tag-checker') assert.equal(result.imagesMissingAlt,1);
    if(key==='robots-txt-checker') assert.equal(result.disallow.length,1);
    if(key==='xml-sitemap-checker') assert.equal(result.duplicates,1);
    if(key==='http-header-checker') assert.equal(result.headers['x-robots-tag'],'noindex');
    if(key==='redirect-checker') assert.equal(result.statuses.length,2);
    await page.click('#clear');
    assert.ok(await page.isHidden('#result'));
   }
   if(path==='/tools/'){
    const inputs=['<title>Demo</title>','User-agent: *','<urlset><url><loc>https://example.org</loc></url></urlset>','HTTP/2 200','HTTP/2 301'];
    for(const [i,b] of (await page.locator('#tabs button').all()).entries()){
     await b.click();await page.fill('#source',inputs[i]);await page.click('#run');JSON.parse(await page.innerText('#result'));
    }
   }
  }
  assert.deepEqual(errors,[]);await page.close();
 }
}finally{await browser.close();server.close()}
