import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../dist/core/store.js';
import { runTechnicalAudit } from '../dist/core/auditor.js';

const root = 'https://example.org/';
function fixture(t) {
    const db = new Store(':memory:');
    t.after(() => db.close());
    db.createCrawl('a', { startUrl: root }, 'completed');
    return db;
}
function page(path, extra = {}) {
    return { url: root + path, depth: 1, statusCode: 200, outcome: 'success',
        fetchMethod: 'http', fallbackReason: null, h1: ['Éclair'], wordCount: 300, ...extra };
}
test('bounded listings preserve ties, Unicode, filters, counts and complete selected records', t => {
    const db = fixture(t);
    for (const name of ['z','a','b']) db.savePage('a',page(name,{markdown:name}));
    db.savePage('a',page('c',{statusCode:404}));
    db.allPages = () => assert.fail('materialized every page');
    const rows = db.queryPages('a',{statusCategory:'2xx',depth:1,offset:1,limit:1});
    assert.deepEqual([rows.total,rows.filtered,rows.pages[0].markdown],[4,3,'a']);
    assert.equal(db.queryPages('a',{search:'éCL',sortBy:'url',sortOrder:'desc'}).pages[0].markdown,'z');
    db.saveAuditFindings('a',runTechnicalAudit(db,'a'));
    const summary = db.getAuditSummary('a');
    assert.equal(summary.bySeverity.critical,1);
    assert.equal(summary.totalFindings, db.getAuditFindings('a').length);
});
