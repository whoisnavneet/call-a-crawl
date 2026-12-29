import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../dist/core/store.js';
import { CrawlEngine } from '../dist/core/engine.js';

const startUrl = 'https://example.org/';
test('queue batches respect robots, duplicates, depth and page cap after rollback', t => {
    const store = new Store(':memory:');
    t.after(() => store.close());
    store.createCrawl('x', { startUrl });
    store.enqueue('x', startUrl, 0, 3);
    assert.throws(() => store.transaction(() => {
        store.enqueueMany('x', ['discard'], 1, 3);
        throw new Error('rollback');
    }), /rollback/);
    const urls = ['blocked', startUrl, 'a', 'a', 'b', 'c'];
    assert.equal(store.enqueueMany('x', urls, 1, 3, url => url !== 'blocked'), 2);
    assert.equal(store.claim('x').url, startUrl);
    assert.equal(store.claim('x').url, 'a');
    const last = store.claim('x');
    assert.equal(last.url, 'b');
    assert.equal(last.depth, 1);
    assert.ok(!store.claim('x'));
});

test('page extraction preserves navigation, scripts and custom rules before cleanup', async t => {
    const store = new Store(':memory:');
    t.after(() => store.close());
    const options = { startUrl, maxPages: 2, maxDepth: 1, concurrency: 1,
        minJitterMs: 0, maxJitterMs: 0, respectRobots: true, enableExtractionQuality: true,
        customRules: [{ name: 'menu', selector: 'nav', type: 'text' }] };
    t.mock.method(globalThis, 'fetch', async url => {
        if (new URL(url).pathname.includes('.')) return new Response('', {status:404});
        return new Response('<title>Test</title><nav><a href="/two">Next</a></nav>' +
            '<main><h1>Heading</h1><p>' + 'Some example text. '.repeat(35) +
            '</p><img src="/photo.png"></main><script src="/app.js"></script>',
            {headers:{'content-type':'text/html'}});
    });
    store.createCrawl('x', options);
    store.enqueue('x', startUrl, 0, 2);
    await new CrawlEngine(store, 'x', options).run();
    for (const url of [startUrl, startUrl + 'two']) {
        const page = store.getPage('x', url);
        assert.equal(page.outcome, 'success');
        assert.equal(page.customFields.menu, 'Next');
        assert.equal(page.assetCounts.scripts, 1);
        assert.equal(page.assetCounts.images, 1);
        assert.ok(page.quality);
        assert.doesNotMatch(page.cleanHtml, /<nav|<script/);
    }
});
