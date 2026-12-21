import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Store } from '../dist/core/store.js';
import { DatabaseSync } from 'node:sqlite';

const root = fileURLToPath(new URL('../', import.meta.url));
function fixture(t) {
    const base = mkdtempSync(join(tmpdir(), 'crawl upgrade '));
    t.after(() => rmSync(base, { force: true, recursive: true, maxRetries: 5 }));
    const old = join(base, 'old app'), dest = join(base, 'new app');
    const src = join(old, 'data', 'webcrawler.db');
    mkdirSync(join(dest, 'dist/core'), { recursive: true });
    for (const file of ['upgrade.mjs', 'dist/core/store.js', 'package.json'])
        copyFileSync(join(root, file), join(dest, file));
    const store = new Store(src);
    const setVersion = version => writeFileSync(join(old, 'package.json'), JSON.stringify({ name: 'call-a-crawl', version }));
    setVersion('0.9.2');
    store.createCrawl('first', { startUrl: 'https://example.org' }, 'completed');
    store.setSetting('memoryBudgetMb', '2048');
    store.run("INSERT INTO schedules(id,name,start_url,cron_expr,options_json,created_at,updated_at) VALUES('x','weekly','https://example.org','0 0 * * 1','{}','now','now')");
    store.close();
    const run = (...args) => spawnSync(process.execPath, ['upgrade.mjs', ...args, old],
        { cwd: dest, encoding: 'utf8', env: { ...process.env, WEBCRAWLER_DB: '' } });
    return { run, setVersion, dest, src };
}
test('upgrade preflight, verified backup, paused schedules, original preserved and overwrite refused', t => {
    const { src, dest, run } = fixture(t);
    const original = readFileSync(src);
    const pre = run('--check');
    assert.equal(pre.status, 0, pre.stderr);
    assert.ok(!existsSync(join(dest, 'data')));
    const result = run();
    assert.equal(result.status, 0, result.stderr);
    const dir = readdirSync(dest).find(name => name.startsWith('upgrade-backup-'));
    for (const [file, enabled] of [[join(dest,dir,'original.db'),1], [join(dest,'data/webcrawler.db'),0]]) {
        const db = new DatabaseSync(file, { readOnly: true });
        try {
            assert.equal(db.prepare('SELECT enabled FROM schedules').get().enabled, enabled);
            assert.equal(db.prepare('SELECT id FROM crawls').get().id, 'first');
            assert.equal(db.prepare("SELECT value FROM settings WHERE key='memoryBudgetMb'").get().value, '2048');
        } finally { db.close(); }
    }
    assert.equal(run().status, 1);
    assert.deepEqual(readFileSync(src), original);
});
test('refuse downgrade, running crawl, damaged database and missing custom source', t => {
    const { run, setVersion, src, dest } = fixture(t);
    setVersion('99.0.0');
    assert.match(run().stderr, /Downgrade/);
    setVersion('0.9.2');
    assert.equal(run('--db', src + '.missing').status, 1);
    const db = new DatabaseSync(src);
    db.exec("UPDATE crawls SET state='running'");
    db.close();
    assert.match(run().stderr, /Running crawl/);
    writeFileSync(src, 'bad database');
    assert.equal(run().status, 1);
    assert.ok(!existsSync(join(dest, 'data')));
});
