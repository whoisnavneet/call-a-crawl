import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';

const derive = promisify(scrypt);
const hash = (password, salt) => derive(password, salt, 64, {
    N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024
});
export function check(ok, message, statusCode = 400) {
    if (!ok) throw Object.assign(new Error(message), { statusCode, publicMessage: message });
}
export function username(value) {
    check(typeof value === 'string' && /^[a-z0-9][a-z0-9_.-]{2,39}$/i.test(value),
        'Use 3–40 letters, digits, dots, underscores or hyphens for the username.');
    return value.toLowerCase();
}
export async function credentials(password) {
    check(typeof password === 'string' && password.length >= 15 && password.length <= 256,
        'Choose a password of 15–256 characters.');
    const salt = randomBytes(16);
    return [salt, await hash(password, salt)];
}
export class Accounts {
    sessions = new Map();
    failures = new Map();
    working = 0;
    constructor(folder) {
        mkdirSync(folder, { recursive: true, mode: 0o700 });
        // Hold a process-scoped SQLite lock. A crash releases it without a stale PID file.
        this.lock = new DatabaseSync(join(folder, 'server.lock.db'));
        try { this.lock.exec('BEGIN EXCLUSIVE'); }
        catch {
            this.lock.close();
            throw new Error('Instance is already running or locked. Choose a separate --db directory and --port.');
        }
        this.db = new DatabaseSync(join(folder, 'accounts.db'));
        this.db.exec(`
          CREATE TABLE IF NOT EXISTS instance(id INTEGER PRIMARY KEY CHECK(id=1), hostname TEXT, label TEXT, budget INTEGER);
          CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL,
            admin INTEGER NOT NULL, disabled INTEGER DEFAULT 0, temporary INTEGER NOT NULL,
            salt BLOB NOT NULL, digest BLOB NOT NULL, revision INTEGER DEFAULT 0);
        `);
    }
    close() {
        this.db.close();
        this.lock.close();
    }
    settings() { return this.db.prepare('SELECT * FROM instance').get(); }
    list() { return this.db.prepare('SELECT id,name,admin,disabled,temporary FROM users ORDER BY name').all(); }
    user(id) { return this.db.prepare('SELECT * FROM users WHERE id=?').get(id); }
    add(name, keys, admin = false, id = randomUUID()) {
        check(!this.db.prepare('SELECT id FROM users WHERE name=?').get(name), 'Username already exists.', 409);
        this.db.prepare('INSERT INTO users(id,name,admin,temporary,salt,digest) VALUES(?,?,?,?,?,?)')
            .run(id, name, Number(admin), Number(!admin), ...keys);
        return id;
    }
    initialize(settings, name, keys, id) {
        this.db.exec('BEGIN IMMEDIATE');
        try {
            this.db.prepare('INSERT INTO instance VALUES(1,?,?,?)').run(settings.hostname, settings.label, settings.budget);
            this.add(name, keys, true, id);
            this.db.exec('COMMIT');
        } catch (error) {
            this.db.exec('ROLLBACK');
            throw error;
        }
    }
    async verify(name, password) {
        const now = Date.now();
        for (const [key, item] of this.failures) if (item.until <= now) this.failures.delete(key);
        const bucket = this.failures.get(name) || { count: 0, until: now + 300000 };
        check(this.working < 2 && bucket.count < 6,
            'Too many attempts. Try again later.', 429);
        check(typeof password === 'string' && password.length <= 256, 'Invalid credentials.', 401);
        this.working++;
        try {
            const user = this.db.prepare('SELECT * FROM users WHERE name=?').get(name);
            const digest = await hash(password, user?.salt || Buffer.alloc(16));
            if (!user || user.disabled || !timingSafeEqual(digest, user.digest) ||
                this.user(user.id)?.revision !== user.revision) {
                bucket.count++;
                if (this.failures.size >= 500) this.failures.delete(this.failures.keys().next().value);
                this.failures.set(name, bucket);
                check(false, 'Invalid credentials.', 401);
            }
            this.failures.delete(name);
            return user;
        } finally { this.working--; }
    }
    issue(user) {
        const token = randomBytes(32).toString('hex');
        for (const [key, s] of this.sessions) {
            if (s.expires <= Date.now() || s.id === user.id) this.sessions.delete(key);
        }
        this.sessions.set(token, { id: user.id, revision: user.revision, expires: Date.now() + 28800000 });
        return token;
    }
    lookup(token) {
        const session = this.sessions.get(token);
        if (!session || session.expires <= Date.now()) return;
        const user = this.user(session.id);
        if (user && !user.disabled && user.revision === session.revision) return user;
    }
    changePassword(id, keys, temporary) {
        this.db.prepare('UPDATE users SET salt=?,digest=?,temporary=?,revision=revision+1 WHERE id=?')
            .run(...keys, Number(temporary), id);
        this.failures.delete(this.user(id).name);
    }
    disable(id, disabled) {
        this.db.prepare('UPDATE users SET disabled=?,revision=revision+1 WHERE id=?').run(Number(disabled), id);
    }
}
