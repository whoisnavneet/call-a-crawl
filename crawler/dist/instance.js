import Fastify from 'fastify';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { hostname } from 'node:os';
import { Accounts, check, credentials, username } from './accounts.js';
import { Store } from './core/store.js';
import { CrawlManager } from './core/manager.js';
import { LIMITS } from './core/types.js';
import { buildServer } from './server.js';
import { DEFAULT_DB_CONFIG } from './core/db-connector.js';
import { verifyDestination } from './core/asset-db.js';

const page = readFileSync(new URL('../public/account.html', import.meta.url), 'utf8');
const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version;

export function defaultInstanceLabel(value = hostname()) {
    return value.replace(/[^\p{L}\p{N} ._-]/gu, '-').trim().slice(0,64) || 'Call-a-Crawl';
}

function settings(body) {
    const label = String(body.label || '').trim();
    const budget = Number(body.budget);
    const host = String(body.hostname || '').trim().toLowerCase();
    check(/^[\p{L}\p{N} ._-]{1,64}$/u.test(label), 'Enter an instance name using letters, numbers, spaces, dots, underscores or hyphens.');
    check(Number.isInteger(budget) && budget >= 512 && budget <= 16384, 'Choose 512–16384 MiB.');
    check(!host || (host.length <= 253 && host.includes('.') &&
        host.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part)) &&
        /^[a-z]/.test(host.split('.').pop())), 'Enter a DNS hostname such as crawl.example.org without a scheme, path or port.');
    return { label, budget, hostname: host };
}

function connector(body) {
    if (!body.uri) return;
    let url;
    try { url = new URL(body.uri); } catch {}
    check(url && ['postgres:', 'postgresql:', 'mysql:', 'mariadb:'].includes(url.protocol) &&
        url.hostname && url.username && url.pathname.length > 1, 'Provide a PostgreSQL or MySQL URI with a username and database.');
    const mysql = ['mysql:', 'mariadb:'].includes(url.protocol);
    return { ...DEFAULT_DB_CONFIG, enabled: true, engine: mysql ? 'mysql' : 'postgres',
        port: Number(url.port || (mysql ? 3306 : 5432)), connectionUri: body.uri,
        ssl: true, fileUploads: false };
}

export async function serveInstance({ db, port = 3001, setup = false }) {
    process.umask(0o077);
    const path = resolve(db);
    const folder = path + '.instance';
    const accounts = new Accounts(folder);
    const workspaces = new Map();
    let config = accounts.settings();
    if (config && setup) accounts.close();
    check(!config || !setup, 'Team setup is complete. Use the administrator account to make changes.');
    let mode = config ? 'team' : (!setup && existsSync(path) ? 'personal' : 'setup');
    const location = id => id === 'personal' ? path : join(folder, id, 'workspace.db');
    let busy = false;

    // Each dashboard has its own manager, SQLite file, scheduler and graph cache.
    // Only the gateway listens on a socket. Clients never select a workspace path.
    async function open(id, admin = false) {
        if (workspaces.has(id)) return workspaces.get(id);
        const store = new Store(location(id));
        if (config) {
            store.setSetting('nodeName', config.label);
            store.setSetting('memoryBudgetMb', String(config.budget));
        }
        const manager = new CrawlManager(store);
        const app = buildServer(manager, port, { team: !!config, admin, listenHost: '127.0.0.1' });
        const workspace = { app, manager, store };
        workspaces.set(id, workspace);
        await app.ready();
        return workspace;
    }
    async function closeWorkspace(id) {
        const workspace = workspaces.get(id);
        if (!workspace) return;
        await workspace.app.close();
        await workspace.manager.stopAll();
        workspace.store.close();
        workspaces.delete(id);
    }
    if (mode === 'personal') await open('personal');
    if (config) for (const user of accounts.list()) {
        if (!user.disabled) await open(user.id, !!user.admin);
    }

    const control = Fastify({ bodyLimit: 8192 });
    control.setErrorHandler((err, req, reply) => {
        reply.code(err.statusCode || 500).send({ error: err.publicMessage || 'Request failed. Check the input and server configuration.' });
    });
    control.get('/api/health', async () => ({ ok: true, version, setupRequired: mode === 'setup' }));
    for (const url of ['/', '/account']) control.get(url, async (_, reply) =>
        reply.type('text/html; charset=utf-8').send(page));
    control.get('/account/state', async req => {
        const u = accounts.lookup(req.raw.session);
        return { mode, label: config?.label || defaultInstanceLabel(), budget: config?.budget || LIMITS.memoryBudgetMb,
            hostname: config?.hostname || '', name: u?.name, admin: !!u?.admin, temporary: !!u?.temporary,
            users: u?.admin ? accounts.list() : undefined };
    });
    control.post('/account/setup', async req => {
        check(mode === 'setup' && !busy, 'Setup is already complete or in progress.', 409);
        busy = true;
        try {
            const body = req.body || {};
            check(['team', 'personal'].includes(body.mode), 'Choose Personal or Team.');
            const team = body.mode === 'team';
            const spec = settings(body);
            const name = team && username(body.name);
            const keys = team && await credentials(body.password);
            const external = connector(body);
            if (external) {
                try { await verifyDestination(external); }
                catch { check(false, 'Could not authenticate to the database. Check the URI, access and TLS certificate or leave the field blank.'); }
            }
            const id = team ? randomUUID() : 'personal';
            const store = new Store(location(id));
            try {
                store.setSetting('nodeName', spec.label);
                store.setSetting('memoryBudgetMb', String(spec.budget));
                if (external) store.setSetting('externalDbConfig', JSON.stringify(external));
            } finally { store.close(); }
            if (team) {
                accounts.initialize(spec, name, keys, id);
                config = accounts.settings();
            }
            await open(id, team);
            mode = body.mode;
            return { ok: true };
        } finally { busy = false; }
    });
    control.post('/account/login', async (req, reply) => {
        check(config, 'Team mode is not configured.', 403);
        const user = await accounts.verify(username(req.body?.name), req.body?.password);
        reply.header('Set-Cookie', req.raw.cookiePrefix + accounts.issue(user) + req.raw.cookieFlags);
        return { ok: true };
    });
    control.post('/account/logout', async (req, reply) => {
        accounts.sessions.delete(req.raw.session);
        reply.header('Set-Cookie', req.raw.cookiePrefix + '; Max-Age=0' + req.raw.cookieFlags);
        return { ok: true };
    });
    control.post('/account/manage', async req => {
        const user = accounts.lookup(req.raw.session);
        check(user, 'Sign in again.', 401);
        const body = req.body || {};
        const action = body.action;
        check(action === 'password' || user.admin, 'Administrator required.', 403);
        await accounts.verify(user.name, body.current);
        check(!busy, 'Another change is in progress. Try again.', 409);
        busy = true;
        try {
            if (action === 'password') {
                check(body.current !== body.password, 'Choose a different password.');
                accounts.changePassword(user.id, await credentials(body.password), false);
            } else if (action === 'create') {
                const id = accounts.add(username(body.name), await credentials(body.password));
                await open(id);
            } else if (action === 'settings') {
                const spec = settings(body);
                accounts.db.prepare('UPDATE instance SET label=?,budget=?,hostname=? WHERE id=1')
                    .run(spec.label, spec.budget, spec.hostname);
                for (const { store } of workspaces.values()) store.setSetting('nodeName', spec.label);
                config = accounts.settings();
                LIMITS.memoryBudgetMb = spec.budget;
            } else {
                const target = accounts.user(String(body.id));
                check(target && !target.admin, 'Select a member account.');
                if (action === 'reset') accounts.changePassword(target.id, await credentials(body.password), true);
                else if (action === 'disable') {
                    accounts.disable(target.id, true);
                    await closeWorkspace(target.id);
                } else if (action === 'enable') {
                    await open(target.id);
                    accounts.disable(target.id, false);
                } else check(false, 'Unknown account action.');
            }
            return { ok: true };
        } finally { busy = false; }
    });
    await control.ready();
    const server = createServer((req, res) => {
        const host = req.headers.host;
        const local = ['127.0.0.1', 'localhost'].some(h => host === h + (port === 80 ? '' : ':' + server.address().port));
        const remote = config?.hostname && host === config.hostname && req.headers['x-forwarded-proto'] === 'https';
        const route = req.url.split('?')[0];
        const refuse = (code, error) => {
            res.writeHead(code, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error }));
        };
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Frame-Options', 'DENY');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Referrer-Policy', 'no-referrer');
        if ((!local && !remote) || (local && (req.headers['x-forwarded-for'] || req.headers['x-forwarded-proto'] || req.headers.forwarded))) return refuse(403, 'Use localhost or the configured HTTPS hostname.');
        const origin = (local ? 'http://' : 'https://') + host;
        const write = !['GET','HEAD'].includes(req.method);
        const account = route === '/account' || route.startsWith('/account/');
        if (req.headers.origin && req.headers.origin !== origin ||
            write && (account || config) && req.headers.origin !== origin ||
            req.headers['sec-fetch-site'] === 'cross-site' && route !== '/')
            return refuse(403, 'Same-origin request required.');
        req.cookiePrefix = (local ? 'cac_' + server.address().port : '__Host-cac') + '=';
        req.cookieFlags = '; Path=/; HttpOnly; SameSite=Strict' + (local ? '' : '; Secure');
        req.session = req.headers.cookie?.split(/;\s*/).find(v => v.startsWith(req.cookiePrefix))?.slice(req.cookiePrefix.length);
        const user = config && accounts.lookup(req.session);
        if (route === '/api/health' || account || (route === '/' && (mode === 'setup' || config && (!user || user.temporary))))
            return control.routing(req, res);
        if (mode === 'setup') return refuse(409, 'Finish first-run setup.');
        if (config && (!user || user.temporary)) return refuse(401, 'Sign in and change any temporary password.');
        const workspace = workspaces.get(user?.id || 'personal');
        if (!workspace) return refuse(503, 'Workspace unavailable.');
        return workspace.app.routing(req, res);
    });
    try {
        await new Promise((ok, fail) => server.once('error', fail).listen(port, '127.0.0.1', ok));
    } catch (err) {
        await control.close();
        for (const id of workspaces.keys()) await closeWorkspace(id);
        accounts.close();
        throw err;
    }
    return {
        port: server.address().port,
        async close() {
            await new Promise(done => server.close(done));
            await control.close();
            for (const id of workspaces.keys()) await closeWorkspace(id);
            accounts.close();
        }
    };
}
