import { randomUUID } from 'node:crypto';
import { formatsFor } from './formats.js';
import { scrapeUrl } from './scraper.js';
import { archive } from './asset-archive.js';

export class Captures {
    #items = new Map();
    keep(image, minutes) {
        const key = randomUUID();
        const bytes = Buffer.from(image.split(',')[1], 'base64');
        const expiresAt = Date.now() + minutes * 60000;
        const timer = setTimeout(() => this.drop(key), minutes * 60000).unref();
        this.#items.set(key, { bytes, type:image.slice(5,image.indexOf(';')), expiresAt, timer });
        while (this.#items.size > 16 || [...this.#items.values()].reduce((n,i) => n+i.bytes.length,0) > 32*1024*1024)
            this.drop(this.#items.keys().next().value);
        return { path:'/api/captures/'+key, expiresAt:new Date(expiresAt).toISOString() };
    }
    drop(key) {
        clearTimeout(this.#items.get(key)?.timer);
        this.#items.delete(key);
    }
    get(key) {
        const item = this.#items.get(key);
        if (item?.expiresAt > Date.now()) return item;
        this.drop(key);
    }
    close() { for (const key of this.#items.keys()) this.drop(key); }
}

export function screenshotBatch(db, crawlId, input, pool, origins, capture = scrapeUrl) {
    const { limit = 25, offset = 0, ...opts } = input;
    if (!Number.isInteger(limit) || limit < 1 || limit > 50 || !Number.isInteger(offset) || offset < 0)
        throw Error('Use 1–50 pages per batch and a nonnegative offset');
    const shot = { ...opts, type:'screenshot' };
    formatsFor([shot]);
    const crawl = db.prepare('SELECT options FROM crawls WHERE id=?').get(crawlId);
    if (!crawl) throw Error('Unknown crawl');
    if (JSON.parse(crawl.options).authenticated) throw Error('Screenshots require a public crawl');
    const rows = db.prepare(`SELECT rowid AS id,url FROM pages WHERE crawl_id=? AND outcome='success'
        ORDER BY rowid LIMIT ? OFFSET ?`).all(crawlId,limit,offset);
    if (!rows.length) throw Error('No successful pages in this batch');
    const batch = { ids:rows, downloaded:0, skipped:0, screenshot:true };
    const files = archive(batch, origins, async row => {
        const url = new URL(row.url);
        if (origins && !origins.includes(url.origin)) throw Error('Origin not allowed');
        const res = await capture({ url:row.url, formats:[shot] }, url.origin, pool);
        if (!res.success) throw Error('Capture unavailable');
        return { name:'page-'+row.id+(shot.format === 'jpeg' ? '.jpg' : '.png'),
            body:Buffer.from(res.data.screenshot.split(',')[1],'base64') };
    });
    return {batch,files};
}
