import { chmodSync, constants, copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync,
    readFileSync, realpathSync, statfsSync, statSync, unlinkSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = dirname(fileURLToPath(import.meta.url));
const usage = 'upgrade [--check] [--db <old SQLite file>] <old installation folder>';
function requireOk(ok, message) {
    if (!ok) throw new Error(message);
}
function version(folder) {
    const pkg = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
    const match = /^(\d+)\.(\d+)\.(\d+)(?:-beta\.(\d+))?$/.exec(pkg.version);
    requireOk(pkg.name === 'call-a-crawl' && match, 'Expected a Call-a-Crawl installation folder.');
    return { name: pkg.version, parts: match.slice(1).map(x => x === undefined ? Infinity : Number(x)) };
}
function check(db) {
    requireOk(db.prepare('PRAGMA integrity_check').get().integrity_check === 'ok', 'SQLite integrity check failed. Restore a known-good backup.');
    requireOk(!db.prepare("SELECT 1 FROM crawls WHERE state='running' LIMIT 1").get(),
        'Running crawl detected. Stop jobs in the old app and close it first.');
    return ['crawls', 'pages', 'settings', 'schedules'].map(table =>
        db.prepare('SELECT count(*) AS n FROM ' + table).get().n);
}
async function main() {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: {
        check: { type: 'boolean' }, db: { type: 'string' }, help: { type: 'boolean' },
    } });
    if (values.help) return console.log(usage);
    requireOk(positionals.length === 1, usage);
    const [major, minor] = process.versions.node.split('.').map(Number);
    requireOk(major > 22 || (major === 22 && minor >= 13), 'Install Node.js 22.13+ or use Standalone.');
    const { DatabaseSync } = await import('node:sqlite');
    const { Store } = await import('./dist/core/store.js');
    const old = realpathSync(positionals[0]);
    const from = version(old), to = version(root);
    requireOk(old !== root, 'Extract the new ZIP into a separate folder.');
    const diff = from.parts.findIndex((v, i) => v !== to.parts[i]);
    requireOk(diff < 0 || from.parts[diff] < to.parts[diff], 'Downgrade blocked. Relaunch the previous installation instead.');
    requireOk(!process.env.WEBCRAWLER_DB, 'Unset WEBCRAWLER_DB for this upgrade. Pass the old file using --db.');
    const src = realpathSync(values.db || join(old, 'data', 'webcrawler.db'));
    requireOk(statSync(src).isFile() && statSync(src).size > 0, 'Expected a non-empty SQLite database.');
    const data = join(root, 'data');
    const target = join(data, 'webcrawler.db');
    requireOk(!existsSync(data), 'Destination data folder already exists. Use a fresh extraction. Never overwrite existing data.');
    const source = new DatabaseSync(src, { readOnly: true });
    try {
        const generation = () => source.prepare('PRAGMA data_version').get().data_version;
        const initial = generation();
        const counts = check(source);
        const fs = statfsSync(root);
        const bytes = source.prepare('PRAGMA page_count').get().page_count * source.prepare('PRAGMA page_size').get().page_size;
        requireOk(fs.bavail * fs.bsize >= bytes * 3 + 64 * 1024 * 1024, 'Insufficient space. Free three database sizes plus 64 MiB.');
        console.log('Call-a-Crawl ' + from.name + ' -> ' + to.name, { source: src, destination: target, crawls: counts[0], pages: counts[1] });
        if (values.check) return console.log('Preflight passed. No workspace created.');
        const dir = mkdtempSync(join(root, 'upgrade-backup-'));
        const backup = join(dir, 'original.db');
        const stage = join(dir, 'candidate.db');
        console.log('Backup location:', backup);
        source.prepare('VACUUM INTO ?').run(backup);
        chmodSync(backup, 0o600);
        const snapshot = new DatabaseSync(backup, { readOnly: true });
        try { requireOk(String(check(snapshot)) === String(counts), 'Snapshot counts changed. Stop all writers and retry.'); }
        finally { snapshot.close(); }
        copyFileSync(backup, stage, constants.COPYFILE_EXCL);
        const store = new Store(stage);
        let paused;
        try {
            paused = store.db.prepare('UPDATE schedules SET enabled=0 WHERE enabled<>0').run().changes;
            requireOk(String(check(store.db)) === String(counts), 'Migration changed record counts.');
            store.db.prepare('SELECT name FROM crawls LIMIT 0').all();
            store.db.prepare('SELECT custom_label FROM pages LIMIT 0').all();
            store.db.prepare('SELECT anchor_text,rel,target FROM links LIMIT 0').all();
            requireOk(!store.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get().busy, 'Database busy. Close all clients.');
        } finally { store.close(); }
        requireOk(initial === generation(), 'Old database changed. Close clients and retry in a fresh folder.');
        mkdirSync(data, { mode: 0o700 });
        // Atomic no-replace publication on the same local filesystem.
        linkSync(stage, target);
        try { unlinkSync(stage); } catch { console.warn('Remove the extra candidate hard link before using the backup folder.'); }
        console.log('Upgrade complete. Schedules paused:', paused, 'Start this copy and verify history before resuming schedules.');
    } finally { source.close(); }
}
main().catch(err => {
    const hints = {
        ENOENT: 'Check the old installation path and --db file. For a new installation use the normal start script.',
        EACCES: 'Check read and write permissions. Use a writable local folder.',
        EPERM: 'Close clients and use a local filesystem supporting hard links.',
        ENOSPC: 'Free disk space and retry from a fresh extraction.',
        EEXIST: 'Destination occupied. Use a fresh extraction.',
    };
    console.error('Upgrade stopped:', hints[err.code] || err.message);
    console.error('Keep the original installation. Do not start a failed copy. See UPGRADE.md.');
    process.exitCode = 1;
});
