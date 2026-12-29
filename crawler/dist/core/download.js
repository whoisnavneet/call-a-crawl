import { lookup } from 'node:dns/promises';
import { get } from 'node:https';
import { isIPv4 } from 'node:net';
import { basename } from 'node:path';
import { isPrivateIp } from './url.js';

const cap = 25 * 1024 * 1024;
const extensions = /\.(png|jpe?g|gif|webp|avif|ico|pdf|docx?|xlsx?|pptx?|csv|txt|zip|woff2?|ttf|otf|css|mp[34]|webm)$/i;

export function assetRow(db, crawlId, assetId) {
    return db.prepare('SELECT id,url FROM assets WHERE crawl_id=? AND id=?').get(crawlId, assetId);
}

function filename(url, id) {
    const raw = basename(url.pathname).replace(/[^a-zA-Z0-9_.-]/g, '_').slice(-110);
    const name = raw.replace(/^\.+/, '') || 'download';
    return 'asset-' + id + '-' + name + (extensions.test(name) ? '' : '.bin');
}

async function request(url, signal) {
    const host = url.hostname;
    if (host.endsWith('.local') || host === 'localhost' || host.endsWith('.localhost'))
        throw new Error('Local host');
    // Pin the checked address to this socket while preserving TLS hostname verification.
    const address = isIPv4(host) ? host : (await lookup(host, { family: 4 })).address;
    if (!isIPv4(address) || isPrivateIp(address) || /^(192\.0\.2|198\.51\.100|203\.0\.113|192\.88\.99)\./.test(address))
        throw new Error('Non-public address');
    return new Promise((resolve, reject) => {
        get(url, { signal, agent: false, family: 4,
            lookup: (_host, _opts, done) => done(null, address, 4),
            headers: { 'accept-encoding': 'identity' },
        }, resolve).on('error', reject);
    });
}

export async function downloadAsset(row, origins, open = request, limit = cap) {
    const url = new URL(row.url);
    if (url.protocol !== 'https:' || url.port || url.username || url.password ||
        url.hostname.startsWith('[') || (origins && !origins.includes(url.origin)))
        throw new Error('Unsupported file origin');
    const signal = AbortSignal.timeout(30000);
    const response = await open(url, signal);
    try {
        if (response.statusCode !== 200 || Number(response.headers['content-length']) > limit ||
            /html/i.test(response.headers['content-type'] || '') ||
            (response.headers['content-encoding'] || 'identity') !== 'identity')
            throw new Error('Unsupported response');
        const chunks = [];
        let size = 0;
        for await (const chunk of response) {
            size += chunk.length;
            if (size > limit) throw new Error('File too large');
            chunks.push(chunk);
        }
        return { name: filename(url, row.id), body: Buffer.concat(chunks, size) };
    } finally {
        response.destroy();
    }
}
