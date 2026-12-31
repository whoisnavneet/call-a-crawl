// One public page on the project website. No link expansion, authentication or submitted forms.
import assert from 'node:assert/strict';
import { Store } from '../dist/core/store.js';
import { CrawlManager } from '../dist/core/manager.js';
const store = new Store(':memory:');
const manager = new CrawlManager(store,{makeBrowser:()=>null});
try {
    const startUrl = 'https://crawl.webline.cloud/beta/';
    const id = await manager.start({startUrl, maxPages:1, maxDepth:0, maxRetries:0,
        concurrency:1, listOnly:true, subdomainMode:'exact', respectRobots:true});
    await manager.waitFor(id);
    const page = store.getPage(id,startUrl);
    assert.equal(page?.statusCode,200,page?.error);
    assert.equal(page.outcome,'success');
    assert.match(page.markdown,/beta\.3/i);
    assert.equal(store.getAuditSummary(id).evaluatedPages,1);
    console.log('Public beta page passed',page.statusCode,page.wordCount,store.getAuditSummary(id).totalFindings);
} finally {
    await manager.stopAll();
    store.close();
}
