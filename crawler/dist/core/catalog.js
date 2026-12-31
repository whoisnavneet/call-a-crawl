export function catalog(nodes, base, dedupe=true) {
    const list = v => [v ?? []].flat().filter(Boolean);
    const products = nodes.filter(n=>list(n?.['@type']).some(t=>['Product','ProductGroup','https://schema.org/Product','https://schema.org/ProductGroup'].includes(t)));
    const index = new Map(nodes.filter(n=>typeof n?.['@id']==='string').map(n=>[n['@id'],n]));
    const resolve = v => index.get(typeof v==='string'?v:v?.['@id']) ?? v;
    const link = value => {
        if (typeof value !== 'string' || !URL.canParse(value,base)) return null;
        const u = new URL(value,base);
        return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.href : null;
    };
    function details(p) {
        const images = list(p.image).slice(0,50).map(i=>link(typeof i==='string'?i:i.url??i.contentUrl)).filter(Boolean);
        const offers = list(p.offers).slice(0,50).map(resolve).map(o=>({
            price:o.price ?? o.lowPrice ?? o.priceSpecification?.price ?? null, highPrice:o.highPrice ?? null,
            currency:o.priceCurrency ?? o.priceSpecification?.priceCurrency ?? null, availability:o.availability ?? null,
            seller:o.seller?.name ?? null, url:link(o.url), condition:o.itemCondition ?? null
        }));
        return { title:p.name??null, sku:p.sku??null, gtin:p.gtin??p.gtin13??p.gtin14??p.gtin12??p.gtin8??null,
            mpn:p.mpn, color:p.color, size:p.size, material:p.material, url:link(p.url),
            brand:p.brand?.name ?? p.brand ?? null, images:dedupe?[...new Set(images)]:images,
            price:offers[0]?.price??null, currency:offers[0]?.currency??null,
            availability:offers[0]?.availability??null, offers };
    }
    const parents = new Set(products);
    const children = new Set(products.flatMap(p=>list(p.hasVariant).map(resolve)));
    const roots = products.filter(p=>!children.has(p) && !parents.has(resolve(p.isVariantOf)));
    let left = 250;
    const result = [];
    for (const p of (roots.length?roots:products).slice(0,50)) {
        if (!left) break;
        const variants = new Set([...list(p.hasVariant).map(resolve),...products.filter(v=>resolve(v.isVariantOf)===p)]);
        variants.delete(p);
        const selected = [...variants].filter(v=>v && typeof v==='object').slice(0,--left);
        left -= selected.length;
        result.push({...details(p),groupId:p.productGroupID,variesBy:list(p.variesBy),variants:selected.map(details)});
    }
    return result;
}
