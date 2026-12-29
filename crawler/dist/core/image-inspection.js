import { downloadAsset } from './download.js';
import { createHash } from 'node:crypto';

const maxBytes = 8 * 1024 * 1024;
let decoder;
async function inspect(body) {
    if (!decoder) {
        decoder = (await import('sharp')).default;
        decoder.cache({ memory: 16, files: 0, items: 20 });
    }
    // Restrict the decoder to raster formats and bound memory before pixel work.
    const magic = body.subarray(0,12).toString('hex');
    if (!/^(89504e470d0a1a0a|ffd8ff|47494638|52494646........57454250)/.test(magic))
        throw Error('Unsupported raster format');
    const image = decoder(body, { limitInputPixels: 24000000, failOn:'error' });
    const { width, height, format, space, hasAlpha } = await image.metadata();
    const pixels = await image.rotate().flatten({ background:'#fff' }).resize(16,16,{fit:'fill'}).removeAlpha().toColourspace('srgb').raw().toBuffer();
    return { pixels, dimensions:{width,height}, file: { bytes:body.length, format, space, hasAlpha,
        sha256:createHash('sha256').update(body).digest('hex') } };
}
function similar(a,b) {
    if (Math.abs(Math.log(a.ratio/b.ratio)) > 0.03) return false;
    let sum = 0;
    for (let i=0;i<a.pixels.length;i++) sum += (a.pixels[i] - b.pixels[i]) ** 2;
    return sum / a.pixels.length <= 16;
}
export async function enrichImages(data, config, origins, fetchImage = downloadAsset) {
    const seen = [];
    let bytes = 0;
    const deadline = Date.now() + 45000;
    for (const [i, row] of data.imageDetails.entries()) {
        if (i >= 40 || bytes >= 48 * 1024 * 1024 || Date.now() > deadline) {
            row.skipped = 'Inspection limit';
            continue;
        }
        try {
            const { body } = await fetchImage({ id:i+1, url:row.url }, origins, undefined, maxBytes);
            bytes += body.length;
            const { pixels, dimensions, file } = await inspect(body);
            if (config.enrich?.includes('dimensions')) row.dimensions = dimensions;
            if (config.enrich?.includes('file')) row.file = file;
            if (config.enrich?.includes('classification')) {
                const ratio = dimensions.width / dimensions.height;
                row.classification = Math.max(dimensions.width,dimensions.height) <= 64 ? 'icon-sized'
                    : ratio > 1.1 ? 'landscape' : ratio < 0.9 ? 'portrait' : 'square';
            }
            if (config.dedupe === 'visual') {
                const entry = { pixels, ratio:dimensions.width/dimensions.height, url:row.url };
                const match = seen.find(prev => similar(prev,entry));
                if (match) row.duplicateOf = match.url;
                else seen.push(entry);
            }
        } catch { row.skipped = 'Unsupported, unavailable or blocked image'; }
    }
    data.images = data.imageDetails.filter(i => !i.duplicateOf).map(i => i.url);
}
