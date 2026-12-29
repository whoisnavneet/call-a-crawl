import { searchPhoneNumbersInText, isSupportedCountry } from 'libphonenumber-js/max';
import { normalizeUrl } from './url.js';

export function phoneRegion(country) {
    if (country !== undefined && (typeof country !== 'string' || !isSupportedCountry(country)))
        throw Error('Use an ISO two-letter defaultCountry such as IN');
}

export function phones($, text, country) {
    const numbers = new Map();
    function read(value) {
        for (const { number } of searchPhoneNumbersInText(value, { defaultCountry: country })) {
            if (!number.isValid()) continue;
            numbers.set(number.number, { number: number.number, country: number.country ?? null,
                callingCode: number.countryCallingCode, type: number.getType() ?? null });
        }
    }
    $('a[href^="tel:" i]').each((_, el) => {
        try { read(decodeURIComponent($(el).attr('href').slice(4).split(/[;?]/)[0])); }
        catch { /* Bad URL encoding. */ }
    });
    read(text);
    return [...numbers.values()];
}

// Deliberately bounded JSON Schema subset. Extraction uses CSS, never executable templates.
export function checkSchema(root) {
    let count = 0;
    function visit(node, depth) {
        if (++count > 64 || depth > 5 || !node || typeof node !== 'object' || Array.isArray(node))
            throw Error('Invalid schema or too many fields');
        const { type, selector, attribute, properties, required = [] } = node;
        if (Object.keys(node).some(k => !['type','properties','required','items','selector','attribute','description','title','format'].includes(k)))
            throw Error('Unsupported schema keyword');
        if (selector !== undefined && (typeof selector !== 'string' || !selector.trim() || selector.length > 256 || selector.includes('<')))
            throw Error('Invalid field selector');
        if (attribute !== undefined && (typeof attribute !== 'string' || !/^[\w:-]{1,80}$/.test(attribute)))
            throw Error('Invalid field attribute');
        if (node.format !== undefined && (node.format !== 'uri' || type !== 'string')) throw Error('Unsupported field format');
        if (type === 'object') {
            if (!properties || typeof properties !== 'object' || Array.isArray(properties) ||
                !Array.isArray(required) || required.some(key => !Object.hasOwn(properties, key)))
                throw Error('Specify object properties and valid required keys');
            for (const [key, field] of Object.entries(properties)) {
                if (!/^[a-zA-Z_][\w-]{0,63}$/.test(key) || Object.hasOwn(Object.prototype,key) || key === 'prototype')
                    throw Error('Invalid field name');
                visit(field, depth + 1);
            }
        } else if (type === 'array') {
            if (!selector) throw Error('Supply a CSS selector for each array');
            visit(node.items, depth + 1);
        } else if (!['string','number','integer','boolean'].includes(type)) throw Error('Invalid schema field type');
    }
    if (root?.type !== 'object') throw Error('Use an object schema');
    visit(root, 0);
}

export function project($, schema, url) {
    let remaining = 2000;
    function read(scope, node, name) {
        if (--remaining < 0) throw Error('Schema output exceeds 2000 values');
        const { type, selector, attribute } = node;
        const matches = selector ? scope.find(selector) : scope;
        if (type === 'array') {
            if (matches.length > 500) throw Error('Array exceeds 500 matches');
            return matches.toArray().map(el => {
                const result = read($(el), node.items);
                if (result === undefined) throw Error('Array item does not match schema');
                return result;
            });
        }
        const item = matches.first();
        if (!item.length) return;
        if (type === 'object') {
            const data = {};
            for (const [key, field] of Object.entries(node.properties)) {
                const value = read(item, field, key);
                if (value !== undefined) data[key] = value;
                else if (node.required?.includes(key)) throw Error('Missing or invalid field ' + key);
            }
            return data;
        }
        const source = !selector && !attribute && name ? scope.find('[itemprop="'+name+'"],[name="'+name+'"],#'+name+','+name).first() : item;
        const raw = (attribute ? source.attr(attribute) : source.attr('content') ?? source.text())?.trim();
        if (!raw) return;
        if (type === 'string') return node.format === 'uri' ? normalizeUrl(raw,url) ?? undefined : raw;
        if (type === 'boolean') return /^(true|false|1|0)$/i.test(raw) ? /^(true|1)$/i.test(raw) : undefined;
        if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw)) return;
        const n = Number(raw);
        if (type === 'integer' ? Number.isSafeInteger(n) : Number.isFinite(n)) return n;
    }
    const data = read($.root(), schema);
    if (!data) throw Error('Root selector did not match');
    return data;
}
