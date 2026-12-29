import { RE2JS } from 're2js';
import { diffWordsWithSpace } from 'diff';

function range(value, min, max) {
    if (!Number.isInteger(value) || value < min || value > max) throw Error('Invalid numeric filter');
    return value;
}
const fields = ['url','title','description','markdown','h1','canonical','customFields'];
const statuses = ['2xx','3xx','4xx','5xx'];
export function searchPages(db, id, params) {
    const { field='all', pattern='', regex=false, caseSensitive=false, exclude=false, status,
        minDepth=0, maxDepth=50, minWords=0, maxWords=10000000, outcome, method, limit=20, offset=0 } = params;
    if ((field !== 'all' && !fields.includes(field)) || typeof pattern !== 'string' || pattern.length > 256 ||
        [caseSensitive,regex,exclude].some(v => typeof v !== 'boolean') ||
        (status !== undefined && !statuses.includes(status) && !/^[1-5]\d\d$/.test(String(status))))
        throw Error('Invalid search filters');
    range(limit,1,50); range(offset,0,10000000);
    range(minDepth,0,50); range(maxDepth,minDepth,50);
    range(minWords,0,10000000); range(maxWords,minWords,10000000);
    let matcher;
    if (regex) {
        try { matcher = RE2JS.compile(pattern, caseSensitive ? 0 : RE2JS.CASE_INSENSITIVE); }
        catch { throw Error('Invalid or unsupported RE2 expression'); }
    }
    const needle = caseSensitive ? pattern : pattern.toLowerCase();
    const matches = [];
    let total = 0;
    const rows = db.prepare('SELECT data FROM pages WHERE crawl_id=? AND depth BETWEEN ? AND ? ORDER BY rowid');
    for (const {data} of rows.iterate(id, minDepth, maxDepth)) {
        const p = JSON.parse(data);
        if (status && !String(p.statusCode).startsWith(String(status).replace('xx',''))) continue;
        if ((method && p.fetchMethod !== method) || (outcome && p.outcome !== outcome)
            || p.wordCount < minWords || p.wordCount > maxWords) continue;
        let found;
        for (const key of (field === 'all' ? fields : [field])) {
            const source = p[key] ?? '';
            const value = typeof source === 'string' ? source : JSON.stringify(source);
            let index;
            if (matcher) {
                const m = matcher.matcher(value);
                index = m.find() ? m.start() : -1;
            } else index = (caseSensitive ? value : value.toLowerCase()).indexOf(needle);
            if (index >= 0) {
                found = { field:key, snippet:value.slice(Math.max(0,index-55),index+145) };
                break;
            }
        }
        if (Boolean(found) === exclude) continue;
        if (total++ >= offset && matches.length < limit)
            matches.push({ url:p.url, title:p.title?.slice(0,200), status:p.statusCode, depth:p.depth,
                words:p.wordCount, outcome:p.outcome, method:p.fetchMethod, ...found });
    }
    return { total, matches };
}

export function history(db,id) {
    const current = db.prepare("SELECT json_extract(options,'$.startUrl') AS start FROM crawls WHERE id=?").get(id);
    if (!current) throw Error('Unknown crawl');
    const list = db.prepare(`SELECT id,created_at AS date, state FROM crawls
        WHERE json_extract(options,'$.startUrl')=? AND (state='completed' OR id=?)
        ORDER BY created_at DESC,rowid DESC LIMIT 30`).all(current.start,id);
    const totals = db.prepare(`SELECT count(*) pages,count(*) FILTER (WHERE status_code>=400) errors,
        coalesce(sum(json_extract(data,'$.wordCount')),0) words,round(avg(json_extract(data,'$.durationMs'))) avgMs
        FROM pages WHERE crawl_id=?`);
    const findings = db.prepare(`SELECT count(*) issues, count(*) FILTER (WHERE severity IN ('critical','high')) urgent
        FROM audit_findings WHERE crawl_id=?`);
    return list.reverse().map(c => ({...c,...totals.get(c.id),...findings.get(c.id)}));
}

export function comparePages(db, current, { baseline, offset=0, limit=20, pageUrl }) {
    range(limit,1,50); range(offset,0,10000000);
    if (!baseline || !db.prepare('SELECT id FROM crawls WHERE id=?').get(baseline)) throw Error('Unknown baseline');
    const get = db.prepare('SELECT data FROM pages WHERE crawl_id=? AND url=?');
    const pages = db.prepare(`SELECT url FROM pages WHERE crawl_id=? UNION SELECT url FROM pages WHERE crawl_id=? ORDER BY url`);
    const counts = { added:0, removed:0, changed:0, unchanged:0 };
    let total = 0;
    const changes = [];
    const read = (id,url) => JSON.parse(get.get(id,url)?.data ?? 'null');
    for (const {url} of pageUrl ? [{url:pageUrl}] : pages.iterate(current,baseline)) {
        const a=read(baseline,url), b=read(current,url);
        if (!a && !b) throw Error('Unknown URL');
        const modified = {};
        for (const key of ['statusCode','title','canonical','description','h1','robots','wordCount','internalLinks','externalLinks','depth']) {
            if (JSON.stringify(a?.[key]) !== JSON.stringify(b?.[key]))
                modified[key] = [a?.[key] ?? null,b?.[key] ?? null].map(v => Array.isArray(v) ? v.join(' | ').slice(0,400)
                    : typeof v === 'string' ? v.slice(0,400) : v);
        }
        const textChanged = a?.markdown !== b?.markdown;
        const kind = !a ? 'added' : !b ? 'removed' : textChanged || Object.keys(modified).length ? 'changed' : 'unchanged';
        counts[kind]++;
        if (kind === 'unchanged' || total++ < offset || changes.length >= limit) continue;
        const change = { url, kind, modified, textChanged };
        if (pageUrl && textChanged) {
            const before = a?.markdown ?? '', after = b?.markdown ?? '';
            if (before.length + after.length < 100000) {
                const diff = diffWordsWithSpace(before,after,{timeout:150,maxEditLength:1000});
                if (diff) change.diff = diff.map(d => ({ op:d.added ? '+' : d.removed ? '-' : '=', text:d.value }));
            }
            if (!change.diff) {
                let first = 0;
                while (before[first] === after[first] && first < before.length) first++;
                change.excerpt = [before, after].map(text => text.slice(Math.max(0,first-80),first+400));
            }
        }
        changes.push(change);
    }
    return { baseline,current,counts,total,changes };
}
