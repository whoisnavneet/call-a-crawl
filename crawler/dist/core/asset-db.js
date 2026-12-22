import { createHash } from 'node:crypto';
import { resolveDbParams } from './db-connector.js';

export function destination(config) {
    if (!config?.fileUploads) throw new Error('Enable file uploads in the saved database settings first.');
    const uri = config.connectionUri ? new URL(config.connectionUri) : null;
    if (uri && (!['postgres:', 'postgresql:', 'mysql:', 'mariadb:'].includes(uri.protocol) || !uri.hostname))
        throw new Error('Unsupported database URI');
    const p = resolveDbParams(config);
    const mysql = p.engine === 'mysql';
    const prefix = config.tablePrefix || 'cac_';
    if ((!mysql && p.engine !== 'postgres') || !/^[a-zA-Z_][a-zA-Z0-9_]{0,47}$/.test(prefix))
        throw new Error('Choose PostgreSQL or MySQL and a valid table prefix.');
    const host = p.host.replace(/^\[|\]$/g, '');
    const tls = p.ssl || ['verify-ca', 'verify-full'].includes(uri?.searchParams.get('sslmode'));
    if (!tls && !['localhost', '127.0.0.1', '::1'].includes(host))
        throw new Error('Enable TLS for remote database uploads.');
    const options = {
        host, port: uri ? Number(uri.port || (mysql ? 3306 : 5432)) : p.port,
        database: uri ? decodeURIComponent(p.database) : p.database, user: p.username,
        password: uri ? decodeURIComponent(uri.password) : config.password || '',
        ssl: tls ? { rejectUnauthorized: true, ...(mysql && { verifyIdentity: true }) } : false,
    };
    return { mysql, table: prefix + 'asset_files', options };
}

async function connect({ mysql, options }) {
    if (mysql) {
        const { createConnection } = await import('mysql2/promise');
        const connection = await createConnection({ ...options, connectTimeout: 8000, flags: '-LOCAL_FILES' });
        return {
            run: (sql, values = []) => connection.execute({ sql, timeout: 30000 }, values),
            close: () => connection.end(),
        };
    }
    const { Client } = await import('pg');
    const client = new Client({ ...options, connectionTimeoutMillis: 8000, query_timeout: 30000 });
    await client.connect();
    return { run: (sql, values) => client.query(sql, values), close: () => client.end() };
}

export async function uploadAsset(config, crawlId, row, file, open = connect) {
    const target = destination(config);
    const { table, mysql } = target;
    const hash = createHash('sha256').update(file.body).digest('hex');
    const db = await open(target);
    try {
        await db.run(`CREATE TABLE IF NOT EXISTS ${table} (
            crawl_id VARCHAR(256) NOT NULL, asset_id BIGINT NOT NULL, sha256 CHAR(64) NOT NULL,
            filename VARCHAR(255) NOT NULL, source_url TEXT NOT NULL, byte_count BIGINT NOT NULL,
            file_data ${mysql ? 'LONGBLOB' : 'BYTEA'} NOT NULL,
            uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (crawl_id,asset_id,sha256))`);
        const values = [crawlId, row.id, hash, file.name, row.url, file.body.length, file.body];
        const params = values.map((_, i) => mysql ? '?' : '$' + (i + 1)).join(',');
        const conflict = mysql ? 'ON DUPLICATE KEY UPDATE sha256=sha256' : 'ON CONFLICT (crawl_id,asset_id,sha256) DO NOTHING';
        await db.run(`INSERT INTO ${table} (crawl_id,asset_id,sha256,filename,source_url,byte_count,file_data)
            VALUES (${params}) ${conflict}`, values);
        return { table, bytes: file.body.length, sha256: hash };
    } finally {
        await db.close();
    }
}

// Check credentials and database access without creating tables or transferring data.
export async function verifyDestination(config) {
    const db = await connect(destination({ ...config, fileUploads: true }));
    try { await db.run('SELECT 1', []); }
    finally { await db.close(); }
}
