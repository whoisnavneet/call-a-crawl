import { readFileSync, statSync } from 'node:fs';

// Operator-provided Playwright state. No path, login selector or secret comes from a caller.
export function sessionFor(target, env=process.env) {
    const url = new URL(target);
    if (!env.CAC_FORM_STATE || url.protocol !== 'https:' || url.username || url.password ||
        url.origin !== env.CAC_FORM_ORIGIN || url.search || url.hash ||
        !(env.CAC_FORM_URLS || '').split(/\s+/).includes(url.href))
        throw Error('Page outside the approved session');
    const stat = statSync(env.CAC_FORM_STATE);
    if (!stat.isFile() || stat.size > 1048576 || Date.now()-stat.mtimeMs > 3600000 ||
        (process.platform !== 'win32' && (stat.mode & 0o077 || stat.uid !== process.getuid())))
        throw Error('Invalid session file permissions or age');
    const {cookies=[],origins=[]} = JSON.parse(readFileSync(env.CAC_FORM_STATE,'utf8'));
    const state = {
        cookies:cookies.filter(c=>c.domain.replace(/^\./,'')===url.hostname &&
            (c.expires===-1 || c.expires>Date.now()/1000)),
        origins:origins.filter(o=>o.origin===url.origin && o.localStorage?.length)
    };
    if (!state.cookies.length && !state.origins.length) throw Error('Session is empty');
    return state;
}
