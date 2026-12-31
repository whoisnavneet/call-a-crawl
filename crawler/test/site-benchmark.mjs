import { Store } from '../dist/core/store.js';
import { CrawlEngine } from '../dist/core/engine.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'site-bench-'));
const db = new Store(join(dir, 'site.db'));
const startUrl = 'https://example.org/';
const opts = { startUrl, maxPages:2000, maxDepth:12, concurrency:4, userAgent:'Test', maxRetries:0,
    respectRobots:true,minJitterMs:0,maxJitterMs:0 };
const original = globalThis.fetch;
try {
    // Deterministic binary tree with realistic HTML parsing and disk persistence. No network.
    globalThis.fetch = async url => {
        if (url.endsWith('.xml') || url.endsWith('.txt')) return new Response('',{status:404});
        const n = Number(new URL(url).pathname.slice(1));
        const links = [2*n+1,2*n+2].filter(i=>i<opts.maxPages).map(i=>'<a href="/'+i+'">Page '+i+'</a>');
        return new Response('<title>Product page number '+n+'</title><link rel="canonical" href="'+url+'">'+
            '<meta name="description" content="Product '+n+'"><h1>Product '+n+'</h1><nav>'+links.join('')+
            '</nav><main><p>'+('Description '+n+' for this product. ').repeat(70)+'</p></main>',
            {headers:{'content-type':'text/html'}});
    };
    db.createCrawl('tree',opts,'running');
    db.enqueue('tree',startUrl,0,opts.maxPages);
    const t = performance.now(), cpu = process.cpuUsage();
    await new CrawlEngine(db,'tree',opts,()=>null).run();
    const elapsed = performance.now()-t, used = process.cpuUsage(cpu);
    const n = db.one("SELECT count(*) n FROM pages WHERE outcome='success'").n;
    assert.equal(n,opts.maxPages);
    assert.equal(db.pendingCount('tree'),0);
    assert.equal(db.one('SELECT count(*) n FROM links').n,n-1);
    assert.equal(db.one("SELECT count(*) n FROM logs WHERE level='error'").n,0);
    console.log({n,elapsed, pagesPerSecond:n*1000/elapsed,cpuMs:(used.user+used.system)/1000,
        peakKiB:process.resourceUsage().maxRSS,findings:db.getAuditSummary('tree').totalFindings});
} finally {
    globalThis.fetch = original;
    db.close();
    rmSync(dir,{recursive:true,force:true});
}
