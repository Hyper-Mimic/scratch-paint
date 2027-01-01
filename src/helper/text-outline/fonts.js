import {parse as parseFont} from 'opentype.js';

// Bundled Scratch fonts. They are inlined as base64 strings by base64-loader so the
// costume editor can read the real glyph outlines without any network request.
// eslint-disable-next-line import/no-unresolved
import notoSansData from '!base64-loader!scratch-render-fonts/src/NotoSans-Medium.ttf';
// eslint-disable-next-line import/no-unresolved
import sourceSerifData from '!base64-loader!scratch-render-fonts/src/SourceSerifPro-Regular.otf';
// eslint-disable-next-line import/no-unresolved
import handleeData from '!base64-loader!scratch-render-fonts/src/handlee-regular.ttf';
// eslint-disable-next-line import/no-unresolved
import knewaveData from '!base64-loader!scratch-render-fonts/src/Knewave.ttf';
// eslint-disable-next-line import/no-unresolved
import griffyData from '!base64-loader!scratch-render-fonts/src/Griffy-Regular.ttf';
// eslint-disable-next-line import/no-unresolved
import pixelData from '!base64-loader!scratch-render-fonts/src/Grand9K-Pixel.ttf';
// eslint-disable-next-line import/no-unresolved
import scratchData from '!base64-loader!scratch-render-fonts/src/Scratch.ttf';

const BUILTIN_FONT_DATA = {
    'sans serif': notoSansData,
    'serif': sourceSerifData,
    'handwriting': handleeData,
    'marker': knewaveData,
    'curly': griffyData,
    'pixel': pixelData,
    'scratch': scratchData
};

const GENERIC_FAMILIES = new Set([
    'serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'emoji', 'math',
    'fangsong', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded', '-apple-system',
    'blinkmacsystemfont', 'inherit', 'initial', 'unset'
]);

const FALLBACK_FAMILIES = {
    cjk: [
        'microsoft yahei', 'microsoft yahei ui', 'simsun', 'nsimsun', 'simhei', 'dengxian',
        'pingfang sc', 'hiragino sans gb', 'noto sans cjk sc', 'noto sans sc',
        'source han sans sc', 'wenquanyi micro hei', 'arial unicode ms'
    ],
    japanese: [
        'yu gothic', 'yu gothic ui', 'meiryo', 'ms pgothic', 'ms gothic', 'hiragino sans',
        'hiragino kaku gothic pro', 'noto sans cjk jp', 'noto sans jp', 'source han sans jp'
    ],
    korean: [
        'malgun gothic', 'gulim', 'batang', 'dotum', 'noto sans cjk kr', 'noto sans kr',
        'source han sans kr'
    ]
};

const fontCache = new Map();
let localFontsPromise = null;

const normalizeFamily = name => String(name || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();

/**
 * Split a CSS font-family list into individual family names.
 * @param {string} css CSS font-family value.
 * @return {Array<string>} Family names in order.
 */
const splitFamilies = css => {
    const out = [];
    let current = '';
    let quote = '';
    let escaped = false;
    for (const ch of String(css || '')) {
        if (escaped) {
            current += ch;
            escaped = false;
        } else if (ch === '\\') {
            escaped = true;
        } else if (quote) {
            if (ch === quote) {
                quote = '';
            } else {
                current += ch;
            }
        } else if (ch === '"' || ch === '\'') {
            quote = ch;
        } else if (ch === ',') {
            out.push(current.trim());
            current = '';
        } else {
            current += ch;
        }
    }
    out.push(current.trim());
    return out.filter(Boolean);
};

const base64ToBytes = base64 => {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
};

const toBytes = data => {
    if (!data) return null;
    if (data instanceof Uint8Array) return data;
    if (Array.isArray(data)) return new Uint8Array(data);
    if (ArrayBuffer.isView(data)) {
        return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    }
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    if (typeof data === 'string') {
        try {
            const comma = data.indexOf(',');
            const payload = data.startsWith('data:') && comma !== -1 ? data.slice(comma + 1) : data;
            return base64ToBytes(payload);
        } catch (error) {
            return null;
        }
    }
    return null;
};

const readTag = (view, at) => String.fromCharCode(
    view.getUint8(at),
    view.getUint8(at + 1),
    view.getUint8(at + 2),
    view.getUint8(at + 3)
);

const isCollection = bytes => bytes.length >= 12 &&
    readTag(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), 0) === 'ttcf';

const isWoff = bytes => bytes.length >= 44 &&
    readTag(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), 0) === 'wOFF';

const inflate = async data => {
    if (typeof DecompressionStream !== 'function') return null;
    const stream = new Blob([data]).stream()
        .pipeThrough(new DecompressionStream('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
};

// WOFF1 is a thin wrapper around sfnt tables; opentype.js parses the unwrapped sfnt.
// WOFF2 needs a full glyph transform decoder, so it is left for the canvas trace fallback.
const unwoff = async bytes => {
    if (!isWoff(bytes)) return bytes;
    try {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const flavor = view.getUint32(4);
        const count = view.getUint16(12);
        const entries = [];
        for (let i = 0, at = 44; i < count; i++, at += 20) {
            entries.push({
                tag: view.getUint32(at),
                offset: view.getUint32(at + 4),
                compressed: view.getUint32(at + 8),
                original: view.getUint32(at + 12),
                checksum: view.getUint32(at + 16)
            });
        }
        entries.sort((a, b) => a.tag - b.tag);
        const tables = await Promise.all(entries.map(async entry => {
            const raw = bytes.subarray(entry.offset, entry.offset + entry.compressed);
            if (entry.compressed < entry.original) {
                const expanded = await inflate(raw);
                return expanded || null;
            }
            return raw.slice();
        }));
        if (tables.some(table => !table)) return bytes;

        const pad4 = value => (value + 3) & ~3;
        let size = 12 + (count * 16);
        for (const table of tables) size += pad4(table.length);
        const out = new Uint8Array(size);
        const outView = new DataView(out.buffer);
        outView.setUint32(0, flavor);
        outView.setUint16(4, count);
        const power = Math.pow(2, Math.floor(Math.log2(Math.max(1, count))));
        outView.setUint16(6, power * 16);
        outView.setUint16(8, Math.log2(power));
        outView.setUint16(10, (count * 16) - (power * 16));
        let entryAt = 12;
        let bodyAt = 12 + (count * 16);
        for (let i = 0; i < count; i++) {
            outView.setUint32(entryAt, entries[i].tag);
            outView.setUint32(entryAt + 4, entries[i].checksum);
            outView.setUint32(entryAt + 8, bodyAt);
            outView.setUint32(entryAt + 12, entries[i].original);
            entryAt += 16;
            out.set(tables[i], bodyAt);
            bodyAt += pad4(tables[i].length);
        }
        return out;
    } catch (error) {
        return bytes;
    }
};

const readNames = (view, tableAt) => {
    const map = new Map();
    const count = view.getUint16(tableAt + 2);
    const stringsAt = tableAt + view.getUint16(tableAt + 4);
    for (let i = 0; i < count; i++) {
        const record = tableAt + 6 + (i * 12);
        const platform = view.getUint16(record);
        const language = view.getUint16(record + 4);
        const nameId = view.getUint16(record + 6);
        const length = view.getUint16(record + 8);
        const start = stringsAt + view.getUint16(record + 10);
        let text = '';
        let score = 0;
        if (platform === 3 || platform === 0) {
            for (let k = 0; k + 1 < length; k += 2) {
                text += String.fromCharCode(view.getUint16(start + k));
            }
            score = platform === 3 && language === 0x409 ? 3 : 2;
        } else if (platform === 1) {
            for (let k = 0; k < length; k++) {
                text += String.fromCharCode(view.getUint8(start + k));
            }
            score = 1;
        }
        const existing = map.get(nameId);
        if (!existing || existing.score < score) {
            map.set(nameId, {score, text});
        }
    }
    return map;
};

const tableDirectory = (view, offset) => {
    const out = new Map();
    const count = view.getUint16(offset + 4);
    for (let i = 0; i < count; i++) {
        const record = offset + 12 + (i * 16);
        out.set(readTag(view, record), {
            at: view.getUint32(record + 8),
            length: view.getUint32(record + 12)
        });
    }
    return out;
};

const faceNameInfo = (bytes, view, offset) => {
    const dir = tableDirectory(view, offset);
    const nameTable = dir.get('name');
    if (!nameTable) return null;
    const names = readNames(view, nameTable.at);
    return {
        family: normalizeFamily(names.get(16) ? names.get(16).text : names.get(1) ? names.get(1).text : ''),
        style: normalizeFamily(names.get(17) ? names.get(17).text : names.get(2) ? names.get(2).text : '')
    };
};

const styleScore = style => {
    if (!style) return 5;
    if (style === 'regular' || style === 'normal' || style === 'book' || style === 'roman') return 20;
    if (/bold|italic|oblique|black|heavy|light|thin|medium|semibold/.test(style)) return 0;
    return 10;
};

const parseFontWeight = weight => {
    if (typeof weight === 'number' && Number.isFinite(weight)) {
        return Math.max(1, Math.min(1000, weight));
    }
    const text = String(weight || '')
        .trim()
        .toLowerCase();
    if (!text || text === 'normal') return 400;
    if (text === 'bold' || text === 'bolder') return 700;
    if (text === 'lighter') return 300;
    const numeric = parseFloat(text);
    if (Number.isFinite(numeric)) return Math.max(1, Math.min(1000, numeric));
    return 400;
};

const STYLE_WEIGHT_KEYWORDS = [
    ['extralight', 200], ['ultralight', 200],
    ['extrabold', 800], ['ultrabold', 800],
    ['semibold', 600], ['demibold', 600],
    ['thin', 100], ['light', 300], ['medium', 500],
    ['bold', 700], ['heavy', 800], ['black', 900],
    ['regular', 400], ['normal', 400], ['book', 400], ['roman', 400]
];

const weightFromStyle = style => {
    const normalized = normalizeFamily(style);
    if (!normalized) return 400;
    for (const entry of STYLE_WEIGHT_KEYWORDS) {
        if (normalized.indexOf(entry[0]) !== -1) return entry[1];
    }
    return 400;
};

const pickLocalMatches = (matches, targetWeight) => {
    const candidates = matches
        .map(entry => {
            const style = normalizeFamily(entry.style);
            return {entry, style, weight: weightFromStyle(style)};
        })
        .filter(candidate => candidate.style.indexOf('italic') === -1 &&
            candidate.style.indexOf('oblique') === -1);
    if (!candidates.length) return [];
    candidates.sort((a, b) => {
        const distanceA = Math.abs(a.weight - targetWeight) - (a.weight >= targetWeight ? 50 : 0);
        const distanceB = Math.abs(b.weight - targetWeight) - (b.weight >= targetWeight ? 50 : 0);
        return distanceA - distanceB;
    });
    const bestDistance = Math.abs(candidates[0].weight - targetWeight);
    // If the machine only has a face far from the requested weight, the browser itself may
    // synthesise or substitute a different face; let the canvas trace match what is drawn.
    if (bestDistance > 150) return [];
    return candidates.map(candidate => candidate.entry);
};

const pickCollectionFace = (bytes, targetFamily) => {
    if (!isCollection(bytes)) return bytes;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = view.getUint32(8);
    let bestOffset = 0;
    let bestScore = -1;
    for (let i = 0; i < count && 12 + (i * 4) + 4 <= bytes.length; i++) {
        const offset = view.getUint32(12 + (i * 4));
        try {
            const info = faceNameInfo(bytes, view, offset);
            if (!info) continue;
            let score = styleScore(info.style);
            if (targetFamily && info.family === normalizeFamily(targetFamily)) score += 100;
            if (score > bestScore) {
                bestScore = score;
                bestOffset = offset;
            }
        } catch (error) {
            // Skip malformed faces in a collection.
        }
    }
    if (bestOffset === 0) return bytes;
    const dirLength = 12 + (view.getUint16(bestOffset + 4) * 16);
    const out = bytes.slice();
    out.set(bytes.subarray(bestOffset, bestOffset + dirLength), 0);
    return out;
};

const parseBytes = async (bytes, targetFamily) => {
    if (!bytes) return null;
    try {
        let prepared = await unwoff(bytes);
        prepared = pickCollectionFace(prepared, targetFamily);
        const buffer = prepared.buffer.slice(
            prepared.byteOffset,
            prepared.byteOffset + prepared.byteLength
        );
        return parseFont(buffer);
    } catch (error) {
        return null;
    }
};

const getBuiltinFont = familyName => {
    const key = normalizeFamily(familyName);
    const data = BUILTIN_FONT_DATA[key];
    if (!data) return Promise.resolve(null);
    const cacheKey = `builtin:${key}`;
    if (!fontCache.has(cacheKey)) {
        fontCache.set(cacheKey, parseBytes(base64ToBytes(data), key));
    }
    return fontCache.get(cacheKey);
};

const findCustomFont = (families, customFonts) => {
    if (!Array.isArray(customFonts)) return null;
    for (const family of families) {
        const normalized = normalizeFamily(family);
        const match = customFonts.find(customFont => {
            const own = normalizeFamily(splitFamilies(customFont.family || '')[0] || customFont.name);
            return own === normalized || normalizeFamily(customFont.name) === normalized;
        });
        if (match) return match;
    }
    return null;
};

const getCustomFont = customFont => {
    const family = splitFamilies(customFont.family || '')[0] || customFont.name || '';
    const key = normalizeFamily(family || customFont.name);
    const bytes = toBytes(customFont.data);
    if (!bytes) return Promise.resolve(null);
    const cacheKey = `custom:${key}:${customFont.format || ''}:${bytes.length}`;
    if (!fontCache.has(cacheKey)) {
        fontCache.set(cacheKey, parseBytes(bytes, key));
    }
    return fontCache.get(cacheKey);
};

const loadLocalFonts = () => {
    if (localFontsPromise) return localFontsPromise;
    if (typeof window === 'undefined' || typeof window.queryLocalFonts !== 'function') {
        localFontsPromise = Promise.resolve([]);
        return localFontsPromise;
    }
    try {
        localFontsPromise = Promise.resolve(window.queryLocalFonts()).catch(() => []);
    } catch (error) {
        localFontsPromise = Promise.resolve([]);
    }
    return localFontsPromise;
};

const loadLocalFamily = (familyName, fontWeight = 400) => {
    const key = normalizeFamily(familyName);
    if (!key || GENERIC_FAMILIES.has(key)) return Promise.resolve(null);
    const targetWeight = parseFontWeight(fontWeight);
    const cacheKey = `local:${key}:${targetWeight}`;
    if (fontCache.has(cacheKey)) return fontCache.get(cacheKey);
    const promise = (async () => {
        const fonts = await loadLocalFonts();
        if (!fonts || !fonts.length) return null;
        const matches = fonts.filter(font => normalizeFamily(font.family) === key);
        if (!matches.length) return null;
        const ordered = pickLocalMatches(matches, targetWeight);
        for (const entry of ordered) {
            try {
                // eslint-disable-next-line no-await-in-loop
                const blob = await entry.blob();
                // eslint-disable-next-line no-await-in-loop
                const bytes = new Uint8Array(await blob.arrayBuffer());
                // eslint-disable-next-line no-await-in-loop
                const font = await parseBytes(bytes, familyName);
                if (font) return font;
            } catch (error) {
                // Try the next face of the same family.
            }
        }
        return null;
    })();
    fontCache.set(cacheKey, promise);
    return promise;
};

const resolveFontChain = async (fontCss, customFonts, fontWeight) => {
    const families = splitFamilies(fontCss);
    const chain = [];
    const seen = new Set();
    const weight = parseFontWeight(fontWeight);
    const isNormalWeight = weight === 400;
    for (const family of families) {
        const key = normalizeFamily(family);
        if (!key || seen.has(key)) continue;
        // CSS generic keywords are resolved by the browser itself: unquoted `Serif` is the
        // generic serif keyword even if an @font-face with that name exists, so the embedded
        // Scratch font would not be what the editor renders. Stop here and let the canvas
        // trace draw the original stack exactly like paper.js does.
        if (GENERIC_FAMILIES.has(key)) break;
        seen.add(key);
        // Embedded / bundled font files only carry a regular face, so non-normal weights
        // (bold text imported from SVG, etc.) are left to local font lookup or the canvas
        // trace, which renders the exact weight the browser uses.
        if (isNormalWeight && BUILTIN_FONT_DATA[key]) {
            // eslint-disable-next-line no-await-in-loop
            const font = await getBuiltinFont(key);
            if (font) chain.push({key, font});
            continue;
        }
        const custom = findCustomFont([family], customFonts);
        if (isNormalWeight && custom && !custom.system) {
            // eslint-disable-next-line no-await-in-loop
            const font = await getCustomFont(custom);
            if (font) {
                chain.push({key, font});
                continue;
            }
            // The browser renders this custom font through CSS even if we cannot read its
            // file (WOFF2, missing data). Stop here so later families are not mistaken for
            // the rendered font; the canvas trace uses the original full font stack.
            break;
        }
        // System fonts added through the font manager (and native font stacks) have no
        // embedded bytes; resolve them from the local fonts. If that is unavailable, stop
        // at this family for the same reason: the browser still draws it, not the next one.
        // eslint-disable-next-line no-await-in-loop
        const local = await loadLocalFamily(key, weight);
        if (local) {
            chain.push({key, font: local});
            continue;
        }
        break;
    }
    return chain;
};

const fallbackFamiliesForChar = char => {
    const code = char.codePointAt(0);
    if (code >= 0x3040 && code <= 0x30ff) return FALLBACK_FAMILIES.japanese;
    if (code >= 0xac00 && code <= 0xd7af) return FALLBACK_FAMILIES.korean;
    if ((code >= 0x3400 && code <= 0x4dbf) || (code >= 0x4e00 && code <= 0x9fff) ||
        (code >= 0xf900 && code <= 0xfaff) || (code >= 0x20000 && code <= 0x2fa1f)) {
        return FALLBACK_FAMILIES.cjk;
    }
    // Other scripts are better served by the browser's own canvas fallback than by
    // picking one of the CJK system fonts.
    return [];
};

const fallbackFontCache = new Map();
const getFallbackFontForChar = char => {
    const families = fallbackFamiliesForChar(char);
    const cacheKey = `fallback:${char}`;
    if (fallbackFontCache.has(cacheKey)) return fallbackFontCache.get(cacheKey);
    const promise = (async () => {
        for (const family of families) {
            // eslint-disable-next-line no-await-in-loop
            const font = await loadLocalFamily(family);
            if (font && font.charToGlyphIndex(char) > 0) return font;
        }
        return null;
    })();
    fallbackFontCache.set(cacheKey, promise);
    return promise;
};

const supportsCluster = (font, cluster) => {
    let checked = false;
    for (const char of cluster) {
        const code = char.codePointAt(0);
        if (code === 0x200d || code === 0xfe0e || code === 0xfe0f) continue;
        checked = true;
        if (font.charToGlyphIndex(char) === 0) return false;
    }
    return checked;
};

export {
    getBuiltinFont,
    getCustomFont,
    getFallbackFontForChar,
    normalizeFamily,
    parseFontWeight,
    resolveFontChain,
    splitFamilies,
    supportsCluster,
    loadLocalFonts
};
