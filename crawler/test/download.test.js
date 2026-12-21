import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { downloadAsset } from '../dist/core/download.js';
import { Store } from '../dist/core/store.js';
import { CrawlManager } from '../dist/core/manager.js';
import { buildServer } from '../dist/server.js';

test('download policy and binary integrity', async () => {
    for (const url of ['http://example.org', 'https://127.0.0.1', 'https://[::1]', 'file:///tmp/a', 'https://user@example.org'])
        await assert.rejects(downloadAsset({ url }));
    const row = { id: 7, url: 'https://example.org/path/test.js?value=hidden' };
    await assert.rejects(downloadAsset(row, ['https://example.com']));
    const open = (statusCode, headers = {}) => async () =>
        Object.assign(Readable.from([Buffer.from([0, 255])]), { statusCode, headers });
    for (const mock of [open(302), open(404), open(200, { 'content-type': 'text/html' }),
        open(200, { 'content-length': '26214401' })])
        await assert.rejects(downloadAsset(row, null, mock));
    const file = await downloadAsset(row, null, open(200));
    assert.equal(file.name, 'asset-7-test.js.bin');
    assert.deepEqual(file.body, Buffer.from([0, 255]));
});

test('desktop download route checks the crawl, request header and destination', async () => {
    const store = new Store(':memory:');
    const app = buildServer(new CrawlManager(store));
    try {
        store.createCrawl('demo', { startUrl: 'https://example.org' });
        store.run("INSERT INTO assets(crawl_id,page_url,asset_type,url,is_internal) VALUES('demo','/','image','https://127.0.0.1/a.png',0)");
        const post = (id, header) => app.inject({ method: 'POST', url: '/api/crawls/' + id + '/assets/1/download',
            headers: { host: 'localhost', 'x-call-a-crawl': header } });
        assert.equal((await post('demo', '')).statusCode, 400);
        assert.equal((await post('other', 'download')).statusCode, 404);
        assert.equal((await post('demo', 'download')).statusCode, 422);
        const transfer = payload => app.inject({ method: 'POST', url: '/api/crawls/demo/assets/1/transfer',
            headers: { host: 'localhost', 'x-call-a-crawl': 'download' }, payload });
        for (const action of ['both', 'download', 'upload'])
            assert.equal((await transfer({ action })).statusCode, 422);
        for (const payload of [{}, { action: 'delete' }, { action: 'both', url: 'https://example.org' }])
            assert.equal((await transfer(payload)).statusCode, 400);
    } finally {
        await app.close();
        store.close();
    }
});

test('bulk REST action isolates a crawl and reports blocked assets without exposing URLs', async t => {
    const store = new Store(':memory:');
    const app = buildServer(new CrawlManager(store));
    t.after(async () => { await app.close(); store.close(); });
    const post = (id, header = 'download', payload) => app.inject({ method: 'POST',
        url: '/api/crawls/' + id + '/assets/download-all',
        headers: { host: 'localhost', 'x-call-a-crawl': header }, payload });
    store.createCrawl('demo', { startUrl: 'https://example.org' });
    store.createCrawl('other', { startUrl: 'https://example.org' });
    assert.equal((await post('missing')).statusCode, 404);
    assert.equal((await post('demo')).statusCode, 404);
    assert.equal((await post('demo', '')).statusCode, 400);
    assert.equal((await post('demo', 'download', { url: 'https://example.org' })).statusCode, 400);
    for (const id of ['demo', 'demo', 'other'])
        store.run("INSERT INTO assets(crawl_id,page_url,asset_type,url,is_internal) VALUES(?, '/', 'image', 'https://127.0.0.1/private.png?secret', 0)", id);
    const response = await post('demo');
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers['content-type'], 'application/zip');
    const zip = response.rawPayload;
    assert.equal(zip.readUInt32LE(0), 0x04034b50);
    assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50);
    assert.ok(!zip.includes('secret'));
    const report = JSON.parse(zip.toString('utf8', 43, 43 + zip.readUInt32LE(18)));
    assert.equal(report.downloaded, 0);
    assert.equal(report.skipped, 1);
    assert.equal(report.files[0].id, 1);
});

test('archive includes every page, skips failures and keeps duplicate basenames distinct', async t => {
    const { assetBatch, archive } = await import('../dist/core/asset-archive.js');
    const store = new Store(':memory:');
    t.after(() => store.close());
    store.createCrawl('demo', { startUrl: 'https://example.org' });
    for (let i = 0; i < 152; i++)
        store.run("INSERT INTO assets(crawl_id,page_url,asset_type,url,is_internal) VALUES('demo', ?, 'image', ?, 1)",
            '/' + i, 'https://example.org/' + (i % 151) + '/file.png');
    const batch = assetBatch(store.db, 'demo');
    const parts = [];
    for await (const part of archive(batch, undefined, row => downloadAsset(row, undefined, async () => {
        if (row.id === 2) throw new Error('failed');
        return Object.assign(Readable.from([Buffer.from([0, 255, row.id])]), { statusCode: 200, headers: {} });
    }))) parts.push(part);
    const zip = Buffer.concat(parts);
    assert.equal(batch.downloaded, 150);
    assert.equal(batch.skipped, 1);
    assert.equal(zip.readUInt16LE(zip.length - 12), 151);
    assert.ok(zip.includes('asset-151-file.png'));
    assert.ok(!zip.includes('asset-2-file.png'));
});
