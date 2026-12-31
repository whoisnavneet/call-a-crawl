import { httpFetch } from './fetchers.js';
function compile(pattern) {
    const anchored = pattern.endsWith('$');
    const body = (anchored ? pattern.slice(0, -1) : pattern)
        .split('*')
        .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
        .join('.*');
    return new RegExp('^' + body + (anchored ? '$' : ''));
}
export const allowAll = { allowed: () => true, sitemaps: [] };
export const disallowAll = { allowed: () => false, sitemaps: [] };
/** Parse robots.txt for one user agent (most specific matching group, else '*'). */
export function parseRobots(text, userAgent) {
    const groups = [];
    const warnings = new Set();
    const sitemaps = [];
    let cur = null;
    let lastWasAgent = false;
    for (const raw of text.split(/\r?\n/)) {
        const line = raw.replace(/#.*/, '').trim();
        if (!line)
            continue;
        const i = line.indexOf(':');
        if (i < 0) {
            warnings.add('missing directive separator');
            continue;
        }
        const key = line.slice(0, i).trim().toLowerCase();
        const value = line.slice(i + 1).trim();
        if (key === 'user-agent') {
            if (!value) {
                warnings.add('empty user agent');
                continue;
            }
            if (!cur || !lastWasAgent) {
                cur = { agents: [], rules: [] };
                groups.push(cur);
            }
            cur.agents.push(value.toLowerCase());
            lastWasAgent = true;
        }
        else if (key === 'allow' || key === 'disallow') {
            lastWasAgent = false;
            if (!cur) warnings.add('rule before user agent');
            if (value && !value.startsWith('/')) warnings.add('check rule path');
            if (cur && value)
                cur.rules.push({ allow: key === 'allow', pattern: value, re: compile(value) });
        }
        else if (key === 'sitemap') {
            lastWasAgent = false;
            if (!/^https?:\/\//i.test(value)) warnings.add('invalid sitemap URL');
            else sitemaps.push(value);
        }
        else {
            lastWasAgent = false;
        }
    }
    const ua = userAgent.toLowerCase();
    const scored = groups.map(group => ({
        group, score: group.agents.reduce((best,a) =>
            Math.max(best,a === '*' ? 0 : ua.includes(a) ? a.length : -1),-1)
    }));
    const best = scored.reduce((n,g)=>Math.max(n,g.score),-1);
    const rules = scored.filter(g => g.score >= 0 && g.score === best).flatMap(g => g.group.rules);
    return {
        warnings: [...warnings],
        allowed(url) {
            let path;
            try {
                const u = new URL(url);
                path = u.pathname + u.search;
            }
            catch {
                return true;
            }
            let best = null;
            for (const r of rules) {
                if (!r.re.test(path))
                    continue;
                if (!best ||
                    r.pattern.length > best.pattern.length ||
                    (r.pattern.length === best.pattern.length && r.allow && !best.allow)) {
                    best = r;
                }
            }
            return best ? best.allow : true;
        },
        sitemaps,
    };
}
export async function fetchRobots(origin, userAgent) {
    const r = await httpFetch(`${origin}/robots.txt`, origin, userAgent, true);
    if (r.error || r.status === null)
        return allowAll;
    if (r.status >= 500)
        return disallowAll;
    if (r.status >= 400 || r.html === null)
        return allowAll;
    return parseRobots(r.html, userAgent);
}
