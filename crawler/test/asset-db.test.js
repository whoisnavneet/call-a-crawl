import test from 'node:test';
import assert from 'node:assert/strict';
import { destination, uploadAsset } from '../dist/core/asset-db.js';
import { Store } from '../dist/core/store.js';
import { CrawlManager } from '../dist/core/manager.js';
import { buildServer } from '../dist/server.js';

const config = { fileUploads: true, engine: 'mysql', connectionUri: 'mysql://test:a%40b@db.example.org/archive?ssl=true' };
const row = { id: 4, url: "https://example.org/it's.pdf" };
const file = { name: 'asset-4-test.pdf', body: Buffer.from([255, 0, 13]) };

test('upload requires explicit opt-in, validated prefix and verified remote TLS', () => {
    assert.throws(() => destination({}));
    assert.throws(() => destination({ ...config, tablePrefix: 'invalid;' }));
    assert.throws(() => destination({ ...config, connectionUri: 'mysql://db.example.org/archive' }));
    assert.throws(() => destination({ ...config, connectionUri: '', engine: 'sqlite_remote' }));
    const { options } = destination(config);
    assert.equal(options.password, 'a@b');
    assert.equal(options.port, 3306);
    assert.equal(options.ssl.rejectUnauthorized, true);
});

test('file bytes are bound as parameters and failed writes release the connection', async () => {
    for (const mysql of [true, false]) {
        let closed = false;
        const cfg = mysql ? config : { fileUploads: true, engine: 'postgres', host: 'localhost' };
        const queries = [];
        const open = async () => ({
            async run(sql, args) { queries.push({ sql, args }); if (args) throw new Error('write failed'); },
            async close() { closed = true; },
        });
        await assert.rejects(uploadAsset(cfg, 'abc', row, file, open), /write failed/);
        assert.equal(closed, true);
        assert.ok(queries[0].sql.includes(mysql ? 'LONGBLOB' : 'BYTEA'));
        assert.ok(!queries[1].sql.includes(row.url));
        assert.deepEqual(queries[1].args.at(-1), file.body);
    }
});

test('saved connector masks URI secrets and preserves them during settings updates', async () => {
    const store = new Store(':memory:');
    const app = buildServer(new CrawlManager(store));
    try {
        const request = payload => app.inject({ url: '/api/admin/db/config', method: payload ? 'POST' : 'GET',
            headers: { host: 'localhost' }, payload });
        const saved = await request(config);
        assert.equal(saved.statusCode, 200);
        assert.ok(!saved.body.includes('a%40b'));
        const settings = (await request()).json().config;
        assert.equal(settings.connectionUri, '••••••••');
        await request({ ...settings, fileUploads: false });
        const actual = JSON.parse(store.getSetting('externalDbConfig'));
        assert.equal(actual.connectionUri, config.connectionUri);
        assert.equal(actual.fileUploads, false);
    } finally {
        await app.close();
        store.close();
    }
});
