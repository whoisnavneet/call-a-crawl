import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
export const devices = {
    compact: [320, 640], phone: [390, 844], landscape: [844, 390], tablet: [768, 1024]
};

export async function viewportChecks(page, names, measure) {
    const original = page.viewportSize();
    const results = [];
    try {
        for (const name of names) {
            const [width,height] = devices[name];
            await page.setViewportSize({width,height});
            await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            results.push({name, viewport:{width,height}, ...await measure()});
        }
    } finally { await page.setViewportSize(original); }
    return results;
}

export async function auditAccessibility(page) {
    // Evaluate the locally installed library, without allowing the page to choose a script URL.
    const source = await readFile(axePath, 'utf8');
    return page.evaluate(source + '\n;(async () => {' +
        'const result = await window.axe.run(document,{iframes:false,runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]}});' +
        'return (' + summarizeAxe.toString() + ')(result);})()');
}

function summarizeAxe(result) {
    const summarize = r => ({
        id:r.id, impact:r.impact, help:r.help, helpUrl:r.helpUrl, count:r.nodes.length,
        examples:r.nodes.slice(0,5).map(n => ({target:n.target.join(' ').slice(0,300),
            reason:n.failureSummary?.slice(0,600)}))
    });
    return {engine:result.testEngine, passed:result.passes.length,
        violations:result.violations.map(summarize), review:result.incomplete.map(summarize)};
}

export function designSystem() {
    const tokens = new Map();
    const properties = ['color','backgroundColor','borderColor','fontFamily','fontSize','fontWeight',
        'lineHeight','letterSpacing','borderRadius','boxShadow','padding','margin','gap'];
    const add = (key,value) => {
        if (!value || value.length > 180 || /url\(/i.test(value)) return;
        const counts = tokens.get(key) ?? new Map();
        counts.set(value, (counts.get(value) ?? 0) + 1);
        tokens.set(key,counts);
    };
    const components = [];
    const nodes = document.querySelectorAll('body,body *');
    let sampled = 0;
    for (let i=0;i<Math.min(2500,nodes.length);i++) {
        const el = nodes[i];
        if (!el.getClientRects().length) continue;
        const style = getComputedStyle(el);
        sampled++;
        for (const key of properties) add(key,style[key]);
        if (components.length < 30 && el.matches('button,a[href],input,h1,h2,nav,header,footer,[role=button]'))
            components.push({element:el.localName,...Object.fromEntries(properties.map(k=>[k,style[k].slice(0,140)]))});
    }
    const root = getComputedStyle(document.documentElement);
    const variables = [...root].filter(k=>/^--.*(color|font|radius|space|shadow|size|gap|brand)/i.test(k))
        .slice(0,100).map(k=>[k,root.getPropertyValue(k).trim().slice(0,150)]).filter(([,v])=>! /url\(/i.test(v));
    return {sampled, truncated:nodes.length>2500, variables:Object.fromEntries(variables), components,
        tokens:Object.fromEntries([...tokens].map(([k,v])=>[k,[...v].sort((a,b)=>b[1]-a[1]).slice(0,20)
            .map(([value,count])=>({value,count}))]))};
}

export async function grammar($, language='auto') {
    const body = $('body').clone();
    body.find('script,style,code,pre,noscript,template,[hidden],textarea').remove();
    body.find('p,li,h1,h2,h3,div,br').after('\n');
    const text = body.text().replace(/[ \t]+/g,' ').trim();
    const issues = [];
    let offset = 0;
    const signal = AbortSignal.timeout(30000);
    while (offset < Math.min(text.length,100000) && issues.length < 300) {
        let chunk = text.slice(offset,Math.min(offset+10000,100000));
        if (offset+chunk.length < text.length) {
            const end = Math.max(chunk.lastIndexOf('\n'),chunk.lastIndexOf('. '));
            const boundary = end > 5000 ? end : chunk.lastIndexOf(' ');
            if (boundary > 5000) chunk = chunk.slice(0,boundary+1);
        }
        const res = await fetch('http://127.0.0.1:8081/v2/check',{method:'POST',signal,redirect:'error',
            body:new URLSearchParams({language,text:chunk})});
        if (!res.ok) throw Error('Local language server failed');
        const {matches} = await res.json();
        for (const item of matches.slice(0,300-issues.length))
            issues.push({offset:offset+item.offset,length:item.length,rule:item.rule.id,
                category:item.rule.category?.id, message:item.message, context:item.context,
                suggestions:item.replacements.slice(0,5).map(r=>r.value)});
        offset += chunk.length;
    }
    return {language,checked:offset,truncated:offset<text.length || issues.length===300,issues};
}
