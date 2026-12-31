import { Store } from '../dist/core/store.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'crawl-bench-'));
const db = new Store(join(dir, 'bench.db'));
try {
    const startUrl = 'https://example.org/';
    db.createCrawl('bench', { startUrl }, 'completed');
    db.transaction(() => {
        for (let i = 0; i < 10000; i++)
            db.savePage('bench', { url: startUrl + i, depth: i % 10, statusCode: 200,
                outcome: 'success', fetchMethod: 'http', fallbackReason: null,
                title: 'Page ' + i, h1: [], markdown: 'm'.repeat(2048), cleanHtml: 'h'.repeat(2048) });
    });
    const cpu = process.cpuUsage();
    const times = [];
    for (let i = 0; i < 10; i++) {
        const t = performance.now();
        const result = db.queryPages('bench', { statusCategory: '2xx', offset: 5000, limit: 50 });
        times.push(performance.now() - t);
        assert.equal(result.pages.length, 50);
        assert.equal(result.pages[0].url, startUrl + 5);
        assert.equal(result.filtered, 10000);
    }
    const used = process.cpuUsage(cpu);
    console.log({ medianMs: times.sort((a,b) => a-b).slice(4,6).reduce((a,b) => (a+b)/2),
        cpuMs: (used.user + used.system) / 1000, peakKiB: process.resourceUsage().maxRSS });
} finally {
    db.close();
    rmSync(dir, {recursive:true, force:true});
}
