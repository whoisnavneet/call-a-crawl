import { crc32 } from 'node:zlib';
import { assetRow, downloadAsset } from './download.js';

// Snapshot IDs only. Keep at most one downloaded file plus ZIP metadata in memory.
export function assetBatch(db, crawlId) {
    if (!db.prepare('SELECT 1 FROM crawls WHERE id=?').get(crawlId))
        return { error: 'Unknown crawl', status: 404 };
    const ids = db.prepare('SELECT MIN(id) AS id FROM assets WHERE crawl_id=? GROUP BY url ORDER BY MIN(id) LIMIT 65535')
        .all(crawlId);
    if (!ids.length) return { error: 'No assets recorded for this crawl', status: 404 };
    // Reserve one ZIP32 entry for the manifest and avoid ZIP64 sentinel values.
    if (ids.length > 65533) return { error: 'ZIP supports up to 65,533 distinct assets', status: 413 };
    return { ids, db, crawlId, downloaded: 0, skipped: 0 };
}

// Store binary files without recompressing media. All paths are generated ASCII basenames.
export async function* archive(batch, origins, fetchFile = downloadAsset) {
    const directory = [];
    let offset = 0;
    function* add(name, body) {
        const path = Buffer.from(name);
        const header = Buffer.alloc(30);
        header.writeUInt32LE(0x04034b50);
        header.writeUInt16LE(20, 4);
        header.writeUInt16LE(33, 12); // 1980-01-01
        header.writeUInt32LE(crc32(body), 14);
        header.writeUInt32LE(body.length, 18);
        header.writeUInt32LE(body.length, 22);
        header.writeUInt16LE(path.length, 26);
        const entry = Buffer.alloc(46);
        entry.writeUInt32LE(0x02014b50);
        entry.writeUInt16LE(20, 4);
        header.copy(entry, 6, 4);
        entry.writeUInt32LE(offset, 42);
        directory.push(entry, path);
        offset += header.length + path.length + body.length;
        yield header;
        yield path;
        yield body;
    }

    const files = [];
    let full = false;
    for (const item of batch.ids) {
        const { id } = item;
        let file;
        if (!full) {
            const row = batch.screenshot ? item : assetRow(batch.db, batch.crawlId, id);
            if (row) {
                try { file = await fetchFile(row, origins); }
                catch { /* Never include signed URLs or network errors in the report. */ }
            }
            if (file && offset + file.body.length > 2 ** 31) full = true;
        }
        if (!file || full) {
            batch.skipped++;
            files.push({ id, ...(batch.screenshot ? { page: batch.downloaded + batch.skipped } : {}), skipped: full ? 'Archive size limit' : 'Unavailable or blocked by download policy' });
            continue;
        }
        yield* add(file.name, file.body);
        batch.downloaded++;
        files.push({ id, ...(batch.screenshot ? { page: batch.downloaded + batch.skipped } : {}), name: file.name, bytes: file.body.length });
    }
    const { downloaded, skipped } = batch;
    yield* add('manifest.json', Buffer.from(JSON.stringify({ downloaded, skipped, files }, null, 2)));
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50);
    end.writeUInt16LE(directory.length / 2, 8);
    end.writeUInt16LE(directory.length / 2, 10);
    end.writeUInt32LE(directory.reduce((n, part) => n + part.length, 0), 12);
    end.writeUInt32LE(offset, 16);
    yield* directory;
    yield end;
}
