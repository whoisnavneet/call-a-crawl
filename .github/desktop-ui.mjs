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
 page.setDefaultTimeout(5000);
 for(let i=0;i<30;i++){
  if((await fetch('http://127.0.0.1:3001/api/health').catch(()=>null))?.ok)break;
  await wait(250);
 }
 await page.goto('http://127.0.0.1:3001');
 await page.click('#finish');
 await page.click('#hero-btn-options-toggle');
 await page.getByText('Advanced Crawl Settings',{exact:true}).click();
 await page.getByText('Custom CSS Extraction Rules & Webhook',{exact:true}).click();
 await page.click('#btn-add-custom-rule');
 await page.click('#tab-scraper');
 await page.getByText(/Page Extractor & Domain Mapper/).waitFor();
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
