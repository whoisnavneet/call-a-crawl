// The user completes the form and MFA directly in a temporary browser.
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { assertPublicTarget } from './core/url.js';

const [login, file] = process.argv.slice(2);
async function main() {
    if (!file || !URL.canParse(login)) throw Error('Provide a login URL and new file path');
    const url=new URL(login);
    if (url.protocol!=='https:' || url.password || url.username || url.search || url.hash)
        throw Error('Use a plain HTTPS sign-in URL');
    await assertPublicTarget(url.href);
    const browser=await chromium.launch({headless:false});
    const input=createInterface({input:process.stdin,output:process.stdout});
    try {
        const context=await browser.newContext({acceptDownloads:false,serviceWorkers:'block'});
        const page=await context.newPage();
        await page.goto(url.href,{waitUntil:'domcontentloaded'});
        const answer=await input.question('Sign in directly. Return to the approved site and type SAVE to save this session for one hour. ');
        if (answer!=='SAVE') return;
        if (new URL(page.url()).origin!==url.origin) throw Error('Return to the original origin first');
        const {cookies,origins}=await context.storageState();
        const state={cookies:cookies.filter(c=>c.domain.replace(/^\./,'')===url.hostname),
            origins:origins.filter(o=>o.origin===url.origin && o.localStorage.length)};
        if (!state.cookies.length && !state.origins.length) throw Error('No session data found');
        await writeFile(file,JSON.stringify(state),{flag:'wx',mode:0o600});
        console.log('Saved private browser state. Remove the file after use.');
    } finally {input.close();await browser.close();}
}
main().catch(e=>{console.error(e.code==='EEXIST'?'Choose a new file path.':'Login failed. Check HTTPS origin, browser installation and destination.');process.exitCode=1;});
