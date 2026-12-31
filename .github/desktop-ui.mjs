import { createServer } from 'node:http';
import { PlaywrightFetcher } from '../crawler/dist/core/fetchers.js';
import {chromium} from '../crawler/node_modules/playwright/index.mjs';
import {spawn} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import assert from 'node:assert/strict';
const app=spawn(process.execPath,['dist/cli.js','serve','--db',process.env.RUNNER_TEMP+'/ui.db'],{stdio:'inherit'});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try{
 const page=await browser.newPage({viewport:{width:1440,height:960}});
 const errors=[];
 page.on('pageerror',e=>{console.error(e);errors.push(e.message)});
 page.setDefaultTimeout(12000);
 for(let i=0;i<30;i++){
  if((await fetch('http://127.0.0.1:3001/api/health').catch(()=>null))?.ok)break;
  await wait(250);
 }
 await page.goto('http://127.0.0.1:3001');
 const [setup] = await Promise.all([page.waitForResponse(r=>r.url().endsWith('/account/setup')), page.click('#finish')]);
 assert.equal(setup.status(),200,setup.ok() ? 'setup' : await setup.text());
 await page.click('#hero-btn-options-toggle');
 await page.getByText('Advanced Crawl Settings',{exact:true}).click();
 await page.getByText('Custom CSS Extraction Rules & Webhook',{exact:true}).click();
 await page.click('#btn-add-custom-rule');
 await page.click('#tab-scraper');
 await page.getByText(/Page Extractor & Domain Mapper/).waitFor();
 await page.click('#extract-options summary');
 await page.check('#extract-fields input[value="emails"]');
 await page.check('#extract-fields input[value="screenshot"]');
 await page.selectOption('#shot-mode','clip');
 await page.fill('#clip-width','240');
 await page.selectOption('#md-preference','auto');
 await page.fill('#scrape-url','https://example.org/');
 await page.route('**/api/scrape',route=>route.fulfill({json:{success:true,data:{
   emails:['person@example.org'],markdown:'Fixture',links:[],linksWithText:[]
 }}}));
 const [extraction]=await Promise.all([
   page.waitForRequest(r=>r.url().endsWith('/api/scrape')),
   page.click('#btn-run-scrape')
 ]);
 assert.ok(extraction.postDataJSON().formats.includes('emails'));
 assert.equal(extraction.postDataJSON().formats.find(f=>f.type==='screenshot').clip.width,240);
 assert.equal(extraction.postDataJSON().formats.find(f=>f.type==='markdown').sourcePreference[0],'markdown-direct');
 await page.waitForSelector('#extra-result');
 assert.match(await page.innerText('#extra-result'),/person@example.org/);
 const [json]=await Promise.all([page.waitForEvent('download'),page.click('#save-extraction')]);
 assert.equal(json.suggestedFilename(),'extraction.json');
 await page.click('#tab-admin');
 await page.click('#tab-workspace');
 await page.evaluate(() => { current = 'zip-fixture'; });
 await page.route('**/api/crawls/zip-fixture/assets/download-all',route =>
   route.fulfill({contentType:'application/zip',body:Buffer.from('504b0506'+'00'.repeat(18),'hex')}));
 const [download, request]=await Promise.all([
   page.waitForEvent('download'),
   page.waitForRequest(r=>r.url().endsWith('/zip-fixture/assets/download-all')),
   page.getByRole('button',{name:'Download all assets (ZIP)'}).click()
 ]);
 assert.equal(request.method(),'POST');
 assert.equal(request.headers()['x-call-a-crawl'],'download');
 assert.equal(download.suggestedFilename(),'crawl-zip-fixture-assets.zip');
 assert.equal(await download.failure(),null);
 await page.evaluate(() => { current = null; });
 await page.click('#wstab-logs');
 await page.waitForSelector('#wspane-logs');
 await page.waitForSelector('#wspane-network');
 await page.click('#wstab-graph');
 await page.waitForSelector('#wspane-graph');
 assert.equal(await page.isVisible('#wspane-network'),false);
 await page.click('#wstab-assets');
 await page.waitForSelector('#wspane-assets');
 assert.deepEqual(errors,[]);
 const fixture=createServer((req,res)=>{
   if(req.url==='/items.json') {
     res.setHeader('Content-Type','application/json');
     res.end('{"count":2}');
   } else {
     res.setHeader('Content-Type','text/html');
     res.end('<meta name="viewport" content="width=device-width"><main><h1>Capture</h1><p>'+
       'fixture '.repeat(50)+'</p></main><script>fetch("/items.json").then(r=>r.json()).then(()=>document.body.id="ready")</script>');
   }
 });
 await new Promise(ok=>fixture.listen(0,'127.0.0.1',ok));
 try {
   const base='http://127.0.0.1:'+fixture.address().port;
   const fetcher=new PlaywrightFetcher('Fixture',base);
   fetcher.launch=async()=>browser;
   const capture=await fetcher.fetch(base+'/', 'domcontentloaded',{
     screenshot:{selector:'main',format:'png'},mobile:true,expressions:['//h1'],waitForSelector:'#ready',
     urls:new Set([base+'/items.json'])
   });
   assert.ifError(capture.error);
   assert.ok(capture.screenshot.startsWith('data:image/png;base64,iVBOR'));
   assert.equal(capture.inspection.mobile.width,390);
   for (let i=0;i<2;i++) {
     const result=await fetcher.fetch(base+'/', 'domcontentloaded',{
       restrictedOrigin:base, screenshot:{clip:{x:0,y:0,width:128,height:64}}
     });
     assert.ifError(result.error);
     const bytes=Buffer.from(result.screenshot.split(',')[1],'base64');
     assert.equal(bytes.readUInt32BE(16),128);
     assert.equal(bytes.readUInt32BE(20),64);
     assert.equal(browser.contexts().length,1);
   }
   assert.deepEqual(capture.inspection.xpath[0].values,['Capture']);
   assert.equal(capture.inspection.network[0].body,'{"count":2}');
 } finally { fixture.close(); }
}finally{app.kill();await browser.close()}

// Exercise first-run server setup and the member invitation flow in real browsers.
const team=spawn(process.execPath,['dist/cli.js','serve','--port','3021','--db',process.env.RUNNER_TEMP+'/team-ui.db'],{stdio:'inherit'});
const web=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
 const origin='http://127.0.0.1:3021';
 for(let i=0;i<60;i++){
  if((await fetch(origin+'/api/health').catch(()=>null))?.ok)break;
  await wait(250);
 }
 const admin=await web.newPage();
 const member=await web.newPage({viewport:{width:390,height:844}});
 for(const p of [admin,member]) {
  p.setDefaultTimeout(8000);
  p.on('pageerror',e=>console.error(e.message));
 }
 const ownerPassword='owner test passphrase';
 const temporary='temporary test passphrase';
 async function login(page,name,password) {
  await page.fill('#login [name=name]',name);
  await page.fill('#login [name=password]',password);
  await page.click('#login button');
 }
 await admin.goto(origin);
 await admin.selectOption('#setup [name=mode]','team');
 await admin.fill('#admin [name=name]','owner');
 await admin.fill('#admin [name=password]',ownerPassword);
 await admin.fill('#admin [name=confirm]',ownerPassword);
 await admin.click('#finish');
 await login(admin,'owner',ownerPassword);
 await admin.click('a[href="/account"]');
 await admin.fill('#manage [name=name]','teammate');
 await admin.fill('#manage [name=password]',temporary);
 await admin.fill('#manage [name=current]',ownerPassword);
 await admin.click('#manage button');
 await admin.waitForSelector('#manage option:text("teammate")',{state:'attached'});
 await member.goto(origin);
 await login(member,'teammate',temporary);
 await member.fill('#change [name=current]',temporary);
 await member.fill('#change [name=password]','member test passphrase');
 await member.fill('#change [name=confirm]','member test passphrase');
 await member.click('#change button');
 await login(member,'teammate','member test passphrase');
 await member.waitForSelector('#tab-home');
 assert.equal(await member.isVisible('#tab-admin'),false);
 await member.click('a[href="/account"]');
 await member.click('#logout');
 await member.waitForSelector('#login');
} finally {team.kill();await web.close()}
