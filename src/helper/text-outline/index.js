import paper from '@turbowarp/paper';
import {
    getFallbackFontForChar,
    normalizeFamily,
    parseFontWeight,
    resolveFontChain,
    supportsCluster
} from './fonts';
import {traceTextWithCanvas} from './trace';

let measureCanvas = null;
let measureContext = null;

const getMeasureContext = () => {
    if (measureContext) return measureContext;
    if (typeof document === 'undefined') return null;
    measureCanvas = document.createElement('canvas');
    measureCanvas.width = 16;
    measureCanvas.height = 16;
    measureContext = measureCanvas.getContext('2d');
    return measureContext;
};

const measureTextWidth = (text, fontFamily, fontSize, fontWeight) => {
    const ctx = getMeasureContext();
    if (!ctx) return 0;
    try {
        ctx.font = `${parseFontWeight(fontWeight)} ${fontSize}px ${fontFamily}`;
        return ctx.measureText(text).width;
    } catch (error) {
        return 0;
    }
};

const splitClusters = text => {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
        const segmenter = new Intl.Segmenter('en', {granularity: 'grapheme'});
        return Array.from(segmenter.segment(text), entry => entry.segment);
    }
    return Array.from(text);
};

const firstMeaningfulChar = cluster => {
    for (const char of cluster) {
        const code = char.codePointAt(0);
        if (code !== 0x200d && code !== 0xfe0e && code !== 0xfe0f) return char;
    }
    return cluster.charAt(0);
};

// Every leaf path needs a non-null `data` object: selection helpers (reshape click/box
// selection, layer list) skip items whose `data` is falsy, unlike freshly drawn shapes
// which get `data = {}` from the drawing tools.
const createContourPath = segments => {
    const path = new paper.Path({segments, closed: true, insert: false});
    path.data = {};
    return path;
};

const pushContourFromCommands = (paths, commands) => {
    let segments = [];
    const flush = () => {
        if (!segments.length) return;
        if (segments.length >= 2) {
            const first = segments[0];
            const last = segments[segments.length - 1];
            if (segments.length > 1 && first.point.getDistance(last.point) < 1e-4) {
                first.handleIn = last.handleIn.clone();
                segments.pop();
            }
            if (segments.length >= 2) {
                paths.push(createContourPath(segments));
            }
        }
        segments = [];
    };
    for (const command of commands) {
        const type = command.type;
        if (type === 'M') {
            flush();
            segments.push(new paper.Segment(new paper.Point(command.x, command.y)));
        } else if (type === 'L') {
            if (!segments.length) continue;
            segments.push(new paper.Segment(new paper.Point(command.x, command.y)));
        } else if (type === 'C') {
            if (!segments.length) continue;
            const previous = segments[segments.length - 1];
            previous.handleOut = new paper.Point(
                command.x1 - previous.point.x,
                command.y1 - previous.point.y
            );
            const next = new paper.Segment(new paper.Point(command.x, command.y));
            next.handleIn = new paper.Point(command.x2 - command.x, command.y2 - command.y);
            segments.push(next);
        } else if (type === 'Q') {
            if (!segments.length) continue;
            const previous = segments[segments.length - 1];
            const c1x = previous.point.x + ((2 / 3) * (command.x1 - previous.point.x));
            const c1y = previous.point.y + ((2 / 3) * (command.y1 - previous.point.y));
            const c2x = command.x + ((2 / 3) * (command.x1 - command.x));
            const c2y = command.y + ((2 / 3) * (command.y1 - command.y));
            previous.handleOut = new paper.Point(c1x - previous.point.x, c1y - previous.point.y);
            const next = new paper.Segment(new paper.Point(command.x, command.y));
            next.handleIn = new paper.Point(c2x - command.x, c2y - command.y);
            segments.push(next);
        } else if (type === 'Z') {
            flush();
        }
    }
    flush();
};

const pushContourFromPoints = (paths, points) => {
    if (points.length < 3) return;
    const segments = points.map(point => new paper.Segment(new paper.Point(point.x, point.y)));
    paths.push(createContourPath(segments));
};

const getItemFontSize = item => {
    const raw = typeof item.fontSize === 'number' ? item.fontSize : parseFloat(item.fontSize);
    return Number.isFinite(raw) && raw > 0 ? raw : 40;
};

const getItemLeading = (item, fontSize) => {
    const raw = typeof item.leading === 'number' ? item.leading : parseFloat(item.leading);
    return Number.isFinite(raw) && raw > 0 ? raw : fontSize * 1.2;
};

const findFaceForCluster = async (cluster, chain, cache) => {
    const cacheKey = `${cluster}`;
    if (cache.has(cacheKey)) return cache.get(cacheKey);
    let found = null;
    for (const face of chain) {
        if (supportsCluster(face.font, cluster)) {
            found = face;
            break;
        }
    }
    if (!found && chain.length) {
        // Only look for a CJK system font when the requested family itself was resolved;
        // an unresolved stack is traced with the browser's own font fallback instead.
        const baseChar = firstMeaningfulChar(cluster);
        const fallbackFont = await getFallbackFontForChar(baseChar);
        if (fallbackFont && fallbackFont.charToGlyphIndex(baseChar) > 0) {
            found = {key: `fallback:${normalizeFamily(baseChar)}`, font: fallbackFont};
        }
    }
    cache.set(cacheKey, found);
    return found;
};

const buildRuns = async (line, chain, cache) => {
    const clusters = splitClusters(line);
    const runs = [];
    for (const cluster of clusters) {
        // eslint-disable-next-line no-await-in-loop
        const face = await findFaceForCluster(cluster, chain, cache);
        const previous = runs.length ? runs[runs.length - 1] : null;
        const type = face ? 'face' : 'trace';
        const key = face ? face.key : 'trace';
        if (previous && previous.type === type && previous.key === key) {
            previous.text += cluster;
        } else {
            runs.push({type, key, face, text: cluster});
        }
    }
    return runs;
};

const outlineTextContent = async (item, customFonts) => {
    const content = typeof item.content === 'string' ? item.content : '';
    if (!content) return null;
    const fontFamily = item.font || 'sans-serif';
    const fontWeight = typeof item.fontWeight === 'string' || typeof item.fontWeight === 'number' ?
        item.fontWeight : 'normal';
    const fontSize = getItemFontSize(item);
    const leading = getItemLeading(item, fontSize);
    const justification = item.justification || 'left';
    const chain = await resolveFontChain(fontFamily, customFonts, fontWeight);
    const clustersCache = new Map();
    const lines = content.split(/\r\n|\n|\r/mg);
    const paths = [];
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
        const line = lines[lineIndex];
        if (!line.length) continue;
        const baseline = lineIndex * leading;
        const lineWidth = measureTextWidth(line, fontFamily, fontSize, fontWeight);
        const xStart = justification === 'center' ? -lineWidth / 2 :
            justification === 'right' ? -lineWidth : 0;
        // eslint-disable-next-line no-await-in-loop
        const runs = await buildRuns(line, chain, clustersCache);
        let cursor = xStart;
        for (const run of runs) {
            if (run.type === 'face') {
                const glyphPath = run.face.font.getPath(run.text, cursor, baseline, fontSize);
                pushContourFromCommands(paths, glyphPath.commands);
                cursor += run.face.font.getAdvanceWidth(run.text, fontSize);
            } else {
                const traced = traceTextWithCanvas(run.text, {
                    fontFamily,
                    fontSize,
                    fontWeight,
                    x: cursor,
                    y: baseline
                });
                if (traced) {
                    for (const contour of traced.contours) {
                        pushContourFromPoints(paths, contour);
                    }
                    cursor += traced.advance;
                } else {
                    cursor += measureTextWidth(run.text, fontFamily, fontSize, fontWeight);
                }
            }
        }
    }
    if (!paths.length) return null;
    return paths;
};

/**
 * Convert every selected text item into an outlined group of paths, keeping its
 * position, size, colour, stroke and z-order.
 * @param {Array<paper.PointText>} items Text items to convert.
 * @param {Array<object>} customFonts Custom fonts from the VM font manager.
 * @return {Promise<Array<paper.Group>>} Newly created groups.
 */
const convertTextItemsToOutlines = async (items, customFonts) => {
    const groups = [];
    for (const item of items) {
        if (!(item instanceof paper.PointText) || !item.parent) continue;
        // eslint-disable-next-line no-await-in-loop
        const paths = await outlineTextContent(item, customFonts);
        if (!paths || !paths.length) continue;
        const compound = new paper.CompoundPath({children: paths, insert: false});
        const cloneColor = color => (color && typeof color.clone === 'function' ? color.clone() : color);
        const hasStroke = Boolean(item.strokeColor) &&
            typeof item.strokeWidth === 'number' && item.strokeWidth > 0;
        compound.fillColor = cloneColor(item.fillColor);
        compound.strokeColor = hasStroke ? cloneColor(item.strokeColor) : null;
        compound.strokeWidth = hasStroke ? item.strokeWidth : 0;
        compound.strokeCap = item.strokeCap;
        compound.strokeJoin = item.strokeJoin;
        compound.strokeScaling = item.strokeScaling;
        compound.miterLimit = item.miterLimit;
        compound.dashOffset = item.dashOffset;
        compound.dashArray = item.dashArray ? item.dashArray.slice() : [];
        compound.opacity = typeof item.opacity === 'number' ? item.opacity : 1;
        compound.blendMode = item.blendMode || 'normal';
        compound.visible = item.visible !== false;
        compound.locked = Boolean(item.locked);
        compound.guide = Boolean(item.guide);
        compound.clipMask = Boolean(item.clipMask);
        compound.data = {};
        compound.selected = false;
        compound.name = null;
        const group = new paper.Group({insert: false});
        // PointText keeps its placement/rotation in its matrix while the glyph paths are in
        // text-local coordinates. Bake that matrix into the geometry so the group itself has
        // an identity transform, like every other item the editor creates; otherwise tools
        // that compare segment points with world-space rectangles (reshape box select) fail.
        compound.transform(item.matrix);
        group.addChild(compound);
        group.name = item.name || null;
        const parent = item.parent;
        const index = item.index;
        parent.insertChild(index, group);
        item.remove();
        group.data = {};
        groups.push(group);
    }
    return groups;
};

export {
    convertTextItemsToOutlines,
    outlineTextContent
};
