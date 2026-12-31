import { csvCell } from './exporters.js';

export const groupings = ['directory', 'hostname', 'status', 'depth', 'outcome'];
export function segmentReport(db, id, group = 'directory', search = '', include) {
    if (!groupings.includes(group) || typeof search !== 'string' || search.length > 256)
        throw new Error('Invalid group or search');
    const needle = search.trim().toLowerCase();
    const results = new Map();
    const rows = db.prepare(`SELECT url,depth,status_code,outcome,
        json_extract(data,'$.wordCount') AS words, json_extract(data,'$.durationMs') AS elapsed,
        CASE WHEN ? THEN json_extract(data,'$.markdown') END AS body FROM pages WHERE crawl_id=?`);
    for (const row of rows.iterate(needle ? 1 : 0, id)) {
        if (include && !include(row)) continue;
        if (needle && !row.url.toLowerCase().includes(needle) && !String(row.body ?? '').toLowerCase().includes(needle)) continue;
        const url = URL.canParse(row.url) ? new URL(row.url) : null;
        const value = { directory: '/' + (url?.pathname.split('/')[1] || ''), hostname: url?.hostname,
            status: row.status_code, depth: row.depth, outcome: row.outcome }[group];
        const segment = String(value ?? 'unknown');
        const entry = results.get(segment) ?? { crawlId: id, group, segment, pages: 0, successful: 0,
            httpErrors: 0, words: 0, totalMs: 0 };
        entry.pages++;
        if (row.outcome === 'success') entry.successful++;
        if (row.status_code >= 400) entry.httpErrors++;
        entry.words += Number(row.words) || 0;
        entry.totalMs += Number(row.elapsed) || 0;
        results.set(segment, entry);
    }
    return [...results.values()].sort((a,b) => b.pages - a.pages || a.segment.localeCompare(b.segment));
}

export function segmentsCsv(rows) {
    const columns = ['crawlId','group','segment','pages','successful','httpErrors','words','totalMs'];
    return [columns.join(','), ...rows.map(r => columns.map(k => csvCell(r[k])).join(','))].join('\r\n');
}
