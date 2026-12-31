import { RE2JS } from 're2js';
import { groupings, segmentReport } from './segments.js';

function bounds(value, min, max) {
    if (!Number.isInteger(value) || value < min || value > max) throw Error('Invalid filter range');
    return value;
}

export function profile(input) {
    const {name,group='directory',search='',urlPattern='',minDepth=0,maxDepth=50,status=''} = input;
    if (typeof name!=='string' || !name.trim() || name.length>80 || !groupings.includes(group) ||
        [urlPattern,search,status].some(s=>typeof s!=='string'||s.length>256) ||
        (status && !/^[1-5](xx|\d\d)$/.test(status))) throw Error('Invalid profile');
    bounds(minDepth,0,50);
    bounds(maxDepth,minDepth,50);
    if (urlPattern) RE2JS.compile(urlPattern);
    return {name:name.trim(),group,search,urlPattern,minDepth,maxDepth,status};
}

export function profiles(db) {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='segment_profiles'").get()) return [];
    return db.prepare('SELECT config FROM segment_profiles ORDER BY name').all().map(r=>profile(JSON.parse(r.config)));
}

export function saveProfile(db, input) {
    const config = profile(input);
    db.exec('CREATE TABLE IF NOT EXISTS segment_profiles (name TEXT PRIMARY KEY, config TEXT NOT NULL)');
    db.prepare('INSERT INTO segment_profiles VALUES (?,?) ON CONFLICT(name) DO UPDATE SET config=excluded.config')
        .run(config.name,JSON.stringify(config));
    return config;
}

export function report(db,id,opts={}) {
    if (!opts.profile) return segmentReport(db,id,opts.group,opts.search);
    const p = profiles(db).find(item=>item.name===opts.profile);
    if (!p) throw Error('Unknown segment profile');
    const pattern = p.urlPattern && RE2JS.compile(p.urlPattern);
    return segmentReport(db,id,p.group,p.search,row=>row.depth>=p.minDepth && row.depth<=p.maxDepth &&
        (!p.status || String(row.status_code).startsWith(p.status.replace('xx',''))) &&
        (!pattern || pattern.matcher(row.url).find()));
}

export function networkReport(db,id,opts={}) {
    const {method,type,mime,host,status,minMs=0,minBytes=0,limit=20,offset=0} = opts;
    const clauses = ['crawl_id=?','coalesce(duration_ms,0)>=?','coalesce(size_bytes,0)>=?'];
    const params = [id,bounds(minMs,0,10000000),bounds(minBytes,0,1000000000)];
    for (const [column,value] of [['method',method],['resource_type',type],['content_type',mime],['url',host]]) {
        if (!value) continue;
        if (typeof value!=='string'||value.length>256) throw Error('Invalid filter');
        if (column==='url') {
            if (!/^[a-z0-9.-]+$/i.test(value)) throw Error('Enter a hostname');
            clauses.push("lower(substr(url,instr(url,'://')+3,instr(substr(url,instr(url,'://')+3)||'/','/')-1)) IN (?,?)");
            params.push(value.toLowerCase(),value.toLowerCase()+':443');
        } else {
            clauses.push(column==='content_type'?'instr(lower(content_type),lower(?))>0':column+'=? COLLATE NOCASE');
            params.push(value);
        }
    }
    if (status) {
        if (typeof status!=='string' || !/^[1-5](xx|\d\d)$/.test(status)) throw Error('Invalid status');
        clauses.push('CAST(status_code AS TEXT) LIKE ?');
        params.push(String(status).replace('xx','%'));
    }
    const where = ' FROM network_logs WHERE '+clauses.join(' AND ');
    const stats = db.prepare('SELECT count(*) total,coalesce(sum(size_bytes),0) bytes,avg(duration_ms) meanMs'+where).get(...params);
    const rows = db.prepare('SELECT id,method,url,status_code,resource_type,content_type,duration_ms,size_bytes'+where+
        ' ORDER BY duration_ms DESC,id LIMIT ? OFFSET ?').all(...params,bounds(limit,1,50),bounds(offset,0,10000000));
    for (const row of rows) {
        try { const u = new URL(row.url); row.url = /^https?:$/.test(u.protocol)?(u.origin+u.pathname).slice(0,2048):null; }
        catch { row.url = null; }
    }
    return {...stats,rows};
}

// Compare word trigrams against cluster representatives, never transitive chains.
export function clusters(db,id,{threshold=80,offset=0,limit=200}={}) {
    bounds(threshold,40,100); bounds(offset,0,10000000); bounds(limit,2,500);
    const query = db.prepare("SELECT url,substr(json_extract(data,'$.markdown'),1,12000) copy FROM pages WHERE crawl_id=? AND outcome='success' ORDER BY url LIMIT ? OFFSET ?");
    const groups = [];
    const postings = new Map();
    let scanned=0, skipped=0;
    for (const row of query.iterate(id,limit,offset)) {
        scanned++;
        const words = (row.copy??'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)??[];
        if (words.length<5) { skipped++; continue; }
        const grams = new Set();
        for (let i=2;i<Math.min(words.length,502);i++) grams.add(words.slice(i-2,i+1).join(' '));
        const counts = new Map();
        for (const key of grams) for (const index of postings.get(key)??[]) counts.set(index,(counts.get(index)??0)+1);
        let best, score=0;
        for (const [index,n] of counts) {
            const similarity = 100*n/(groups[index].size+grams.size-n);
            if (similarity>score) { best=index; score=similarity; }
        }
        if (score>=threshold) groups[best].matches.push({url:row.url,percent:Math.round(score*10)/10});
        else {
            const index = groups.push({representative:row.url,size:grams.size,matches:[]})-1;
            for (const key of grams) {
                if (!postings.has(key)) postings.set(key,[]);
                postings.get(key).push(index);
            }
        }
    }
    return {scanned,skipped,threshold,offset,groups:groups.filter(g=>g.matches.length)};
}

export function dashboard(db,id,opts={}) {
    const seed = db.prepare("SELECT json_extract(options,'$.startUrl') seed FROM crawls WHERE id=?").get(id)?.seed;
    if (!seed) throw Error('Missing start URL');
    const recent = db.prepare("SELECT id,created_at FROM crawls WHERE state='completed' AND json_extract(options,'$.startUrl')=? ORDER BY created_at DESC,id DESC LIMIT 12").all(seed);
    return recent.reverse().map(run=>{
        const rows = report(db,run.id,opts);
        const sum = key=>rows.reduce((total,r)=>total+r[key],0);
        const pages=sum('pages');
        return {date:run.created_at,crawlId:run.id,pages,successful:sum('successful'),httpErrors:sum('httpErrors'),
            words:sum('words'),meanMs:pages?Math.round(sum('totalMs')/pages):0};
    });
}
