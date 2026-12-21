import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../dist/core/store.js';
import { CrawlManager } from '../dist/core/manager.js';
import { buildServer } from '../dist/server.js';

test('dashboard totals stay global, empty filters stay empty and failed audits surface', async t => {
    const store = new Store(':memory:');
    const manager = new CrawlManager(store);
    const app = buildServer(manager);
    t.after(async () => { await app.close(); store.close(); });
    const url = 'https://example.org/';
    store.createCrawl('demo', { startUrl: url });
    const get = query => app.inject({ url: '/api/crawls/demo/audit?' + query, headers: { host: 'localhost' } });
    assert.equal((await get('')).json().summary.evaluatedPages, 0);
    store.savePage('demo', { url, depth: 0, statusCode: 404, outcome:'error', fetchMethod:'http', fallbackReason:null });
    store.saveAuditFindings('demo', ['info','low','critical'].map(severity => ({
        severity, targetUrl:url, issueId:'RULE_' + severity, category:'links', confidence:1, recommendation:'Review destination',
    })));
    const { findings, summary } = (await get('severity=low')).json();
    assert.deepEqual(findings.map(f => f.severity), ['low']);
    assert.equal(summary.totalFindings, 3);
    assert.equal(summary.bySeverity.info, 1);
    assert.equal((await get('severity=medium')).json().findings.length, 0);
    assert.equal((await get('issueId=RULE_info&search=DESTINATION')).json().findings.length, 1);
    assert.equal((await get('category=links&search=missing')).json().findings.length, 0);
    assert.equal((await get('')).json().summary.totalFindings, 3);
    store.saveAuditFindings('demo', []);
    assert.ok((await get('')).json().findings.some(f=>f.issueId==='SEO_BROKEN_PAGE_4XX'));
    store.saveAuditFindings('demo', []);
    manager.runAudit = () => { throw new Error('fixture'); };
    assert.equal((await get('')).statusCode, 500);
});
