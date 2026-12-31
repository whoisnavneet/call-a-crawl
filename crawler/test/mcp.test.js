import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { Store } from '../dist/core/store.js';

function fixture(t) {
    const children = [];
    const dir = mkdtempSync(join(tmpdir(), 'cac-mcp-'));
    t.after(async () => {
        await Promise.all(children.map(proc => new Promise(resolve => {
            if (proc.exitCode !== null || proc.signalCode !== null) return resolve();
            proc.once('exit', resolve);
            proc.kill();
        })));
        rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    });
    return { dir, children };
}

async function client(children, args, mock = '') {
    const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
    const preload = mock ? ['--import', 'data:text/javascript,' + encodeURIComponent(mock)] : [];
    const proc = spawn(process.execPath, [...preload, cli, 'mcp', ...args],
        { env: { ...process.env, WEBCRAWLER_DB: '' }, stdio: ['pipe', 'pipe', 'inherit'] });
    children.push(proc);
    const lines = createInterface({ input: proc.stdout })[Symbol.asyncIterator]();
    let id = 0;
    async function send(method, params = {}) {
        proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params, id: ++id }) + '\n');
        const msg = JSON.parse((await lines.next()).value);
        assert.equal(msg.id, id);
        return msg;
    }
    assert.equal((await send('tools/list')).error.code, -32002);
    const init = await send('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'fixture', version: '1' } });
    assert.equal(init.result.protocolVersion, '2025-06-18');
    proc.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
    assert.deepEqual((await send('ping')).result, {});
    const tools = (await send('tools/list')).result.tools.map(t => t.name);
    const call = (name, args) => send('tools/call', { name, arguments: args });
    async function read(name, args) {
        const { result } = await call(name, args);
        assert.equal(result.isError, false, result.content[0].text);
        return JSON.parse(result.content[0].text);
    }
    return { tools, call, read };
}

test('MCP reads saved jobs without interrupting the desktop', { timeout: 15000 }, async t => {
    const { dir, children } = fixture(t);
    const path = join(dir, 'test.db');
    const store = new Store(path);
    const id = { crawlId: 'demo' };
    store.createCrawl('demo', { startUrl: 'https://example.org', webhookUrl: 'secret' }, 'running');
    store.saveAuditFindings('demo', [{ targetUrl: 'https://example.org', issueId: 'title', category: 'seo',
        severity: 'high', confidence: 1, recommendation: 'Add a title' }]);
    store.close();
    const { tools, call, read } = await client(children, ['--db', path]);
    assert.equal(tools.length, 14);
    assert.deepEqual(await read('segment_profiles',{}),[]);
    assert.deepEqual(await read('crawl_dashboard',id),[]);
    assert.equal((await read('crawl_traffic',id)).total,0);
    assert.equal((await read('crawl_clusters',id)).scanned,0);
    assert.equal((await call('crawl_clusters',{...id,threshold:0})).error.code,-32602);
    assert.ok(!tools.includes('scrape_page'));
    assert.deepEqual(await read('search_pages',{...id,regex:true,pattern:'^test'}),{total:0,matches:[]});
    assert.ok(tools.includes('crawl_history'));
    assert.ok(tools.includes('compare_crawls'));
    assert.deepEqual(await read('crawl_segments',id), {total:0,segments:[]});
    assert.equal((await call('start_crawl', {})).error.code, -32602);
    assert.equal((await call('list_pages', { ...id, limit: 51 })).error.code, -32602);
    assert.equal((await call('list_links', { ...id, sql: 'SELECT 1' })).error.code, -32602);
    assert.equal((await call('crawl_status', { crawlId: 'absent' })).result.isError, true);
    assert.ok(!JSON.stringify(await read('list_crawls')).includes('secret'));
    assert.equal((await read('crawl_status', id)).state, 'running');
    assert.equal((await read('audit_findings', id)).findings[0].issue_id, 'title');
    assert.deepEqual(await read('list_links', id), []);
});

test('MCP runs a bounded crawl with synthetic HTTP responses', { timeout: 15000 }, async t => {
    const { children } = fixture(t);
    const url = 'https://1.1.1.1';
    const { tools, read, call } = await client(children, ['--allow-origin', url, '--allow-origin', 'https://127.0.0.1'], `
        globalThis.fetch = async input => new URL(input).pathname === '/'
            ? new Response('<html><title>Test</title><body><h1>Test</h1><a href="/next">Next</a>' + 'text '.repeat(200) + '</body></html>',{headers:{'content-type':'text/html'}})
            : new Response('',{status:404});
    `);
    assert.ok(tools.includes('stop_crawl'));
    assert.ok(tools.includes('scrape_page'));
    const page = await read('scrape_page',{url,formats:['json',{type:'links',includeText:true}]});
    assert.equal(page.json.title,'Test');
    assert.equal(page.linksWithText[0].text,'Next');
    for (const seed of ['https://example.org','https://127.0.0.1'])
        assert.ok((await call('scrape_page',{url:seed})).result.isError);
    assert.ok((await call('scrape_page',{url,formats:['screenshot']})).result.isError);
    for (const seed of ['https://example.org', 'https://127.0.0.1'])
        assert.ok((await call('start_crawl', { url: seed })).result.isError);
    const id = await read('start_crawl', { url, maxPages: 1 });
    for (let i = 0; i < 100 && (await read('crawl_status', id)).state === 'running'; i++) await sleep(50);
    assert.equal((await read('crawl_status', id)).state, 'completed');
    assert.equal((await read('list_pages', id))[0].status_code, 200);
    assert.ok((await read('audit_findings', id)).findings.length);
    const second = await read('start_crawl', { url, maxPages: 5 });
    assert.ok((await read('stop_crawl', second)).stopRequested);
});

test('MCP downloads only recorded assets and never replaces an existing file', { timeout: 15000 }, async t => {
    const { readFileSync } = await import('node:fs');
    const { dir, children } = fixture(t);
    const path = join(dir, 'test.db');
    const store = new Store(path);
    store.createCrawl('demo', { startUrl: 'https://1.1.1.1' });
    store.run("INSERT INTO assets(crawl_id,page_url,asset_type,url,is_internal) VALUES('demo','/','document','https://1.1.1.1/file.pdf?key=123',1)");
    store.close();
    const extra = new Store(path);
    extra.run("INSERT INTO assets(crawl_id,page_url,asset_type,url,is_internal) VALUES('demo','/','document','https://8.8.8.8/private.pdf',0)");
    extra.close();
    const mock = `
        import https from 'node:https';
        import { syncBuiltinESMExports } from 'node:module';
        import { Readable } from 'node:stream';
        https.get = (url, opts, cb) => {
            const res = Readable.from([Buffer.from([0, 255, 1])]);
            cb(Object.assign(res, { statusCode: 200, headers: {} }));
            return res;
        };
        syncBuiltinESMExports();
    `;
    const args = ['--db', path, '--allow-origin', 'https://1.1.1.1', '--download-dir', dir];
    const { read, call, tools } = await client(children, args, mock);
    assert.ok(!tools.includes('download_and_upload_asset'));
    const crawlId = 'demo';
    const [{ assetId }] = await read('list_assets', { crawlId });
    assert.ok(tools.includes('download_all_assets'));
    assert.equal((await call('download_all_assets', { crawlId, path: '../outside' })).error.code, -32602);
    const bundle = await read('download_all_assets', { crawlId });
    assert.equal(bundle.downloaded, 1);
    assert.equal(bundle.skipped, 1);
    const zip = readFileSync(join(dir, bundle.filename));
    assert.ok(zip.includes('manifest.json'));
    assert.ok(zip.includes('asset-1-file.pdf'));
    assert.ok(!zip.includes('private.pdf'));
    assert.ok(!zip.includes('key=123'));
    assert.notEqual((await read('download_all_assets', { crawlId })).filename, bundle.filename);
    const input = { crawlId, assetId };
    assert.equal((await call('download_asset', { ...input, path: '../outside' })).error.code, -32602);
    const result = await read('download_asset', input);
    assert.equal(result.filename, 'asset-1-file.pdf');
    assert.deepEqual(readFileSync(join(dir, result.filename)), Buffer.from([0, 255, 1]));
    assert.ok((await call('download_asset', input)).result.isError);
    const both = await client(children, [...args, '--allow-db-upload'], mock);
    assert.ok(both.tools.includes('download_and_upload_asset'));
    rmSync(join(dir, result.filename));
    const response = await both.call('download_and_upload_asset', input);
    assert.ok(response.result.isError);
    const report = JSON.parse(response.result.content[0].text);
    assert.equal(report.download.ok, true);
    assert.equal(report.upload.ok, false);
    assert.deepEqual(readFileSync(join(dir, result.filename)), Buffer.from([0, 255, 1]));
});

test('MCP browser option is gated by a configured HTTPS origin and returns image content',async t=>{
    const {children}=fixture(t);
    const url='https://1.1.1.1';
    const moduleUrl=new URL('../dist/core/fetchers.js',import.meta.url).href;
    const {call}=await client(children,['--allow-origin',url,'--allow-browser'],`
        const {PlaywrightFetcher}=await import('${moduleUrl}');
        PlaywrightFetcher.prototype.fetch=async (target,strategy,options)=>{
            if(options.restrictedOrigin!=='${url}' || !options.publicOnly) throw Error('Missing browser restriction');
            return {html:'<h1>Rendered</h1>',status:200,finalUrl:target,screenshot:'data:image/png;base64,AQID'};
        };
    `);
    const res=await call('scrape_page',{url,formats:['screenshot','json']});
    assert.equal(res.result.content[1].type,'image');
    assert.equal(JSON.parse(res.result.content[0].text).json.headings[0],'Rendered');
    assert.ok((await call('scrape_page',{url:'https://example.org/',forceBrowser:true})).result.isError);
});
