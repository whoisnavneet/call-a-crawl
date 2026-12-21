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
