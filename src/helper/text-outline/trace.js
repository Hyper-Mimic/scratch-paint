// Fallback glyph outline extraction for fonts whose binary data cannot be parsed (for
// example system fonts when local font access is unavailable, or WOFF2 custom fonts).
// The glyph is drawn with the browser's own font stack onto an offscreen canvas, then
// the alpha channel is traced into closed vector contours with marching squares.
import {parseFontWeight} from './fonts';

const fontStyleFor = options => (
    `${parseFontWeight(options.fontWeight)} ${Math.max(1, options.fontSize)}px ${options.fontFamily}`
);

const EDGE_CASE_SEGMENTS = {
    1: [[3, 0]],
    2: [[0, 1]],
    3: [[3, 1]],
    4: [[1, 2]],
    6: [[0, 2]],
    7: [[3, 2]],
    8: [[2, 3]],
    9: [[0, 2]],
    11: [[1, 2]],
    12: [[3, 1]],
    13: [[0, 1]],
    14: [[3, 0]]
};

let sharedCanvas = null;
let sharedContext = null;

const getContext = () => {
    if (sharedCanvas) return sharedContext;
    if (typeof document === 'undefined') return null;
    sharedCanvas = document.createElement('canvas');
    try {
        sharedContext = sharedCanvas.getContext('2d', {willReadFrequently: true});
    } catch (error) {
        sharedContext = sharedCanvas.getContext('2d');
    }
    return sharedContext;
};

const distanceToSegment = (point, start, end) => {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = (dx * dx) + (dy * dy);
    if (lengthSquared === 0) return Math.hypot(point.x - start.x, point.y - start.y);
    let t = (((point.x - start.x) * dx) + ((point.y - start.y) * dy)) / lengthSquared;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(point.x - (start.x + (t * dx)), point.y - (start.y + (t * dy)));
};

const simplifyOpen = (points, tolerance) => {
    if (points.length <= 2) return points;
    const keep = new Array(points.length).fill(false);
    keep[0] = true;
    keep[points.length - 1] = true;
    const stack = [[0, points.length - 1]];
    while (stack.length) {
        const range = stack.pop();
        const start = range[0];
        const end = range[1];
        let maxDistance = 0;
        let maxIndex = -1;
        for (let i = start + 1; i < end; i++) {
            const distance = distanceToSegment(points[i], points[start], points[end]);
            if (distance > maxDistance) {
                maxDistance = distance;
                maxIndex = i;
            }
        }
        if (maxDistance > tolerance && maxIndex !== -1) {
            keep[maxIndex] = true;
            stack.push([start, maxIndex]);
            stack.push([maxIndex, end]);
        }
    }
    return points.filter((point, index) => keep[index]);
};

const simplifyClosed = (points, tolerance) => {
    if (points.length <= 3) return points;
    let farthest = 1;
    let maxDistance = -1;
    for (let i = 1; i < points.length; i++) {
        const distance = Math.hypot(points[i].x - points[0].x, points[i].y - points[0].y);
        if (distance > maxDistance) {
            maxDistance = distance;
            farthest = i;
        }
    }
    if (farthest <= 0 || farthest >= points.length) {
        return simplifyOpen(points, tolerance);
    }
    const firstHalf = simplifyOpen(points.slice(0, farthest + 1), tolerance);
    const secondHalf = simplifyOpen(points.slice(farthest).concat([points[0]]), tolerance);
    return firstHalf.concat(secondHalf.slice(1, -1));
};

const signedArea = points => {
    let area = 0;
    for (let i = 0, j = points.length - 1; i < points.length; j = i, i++) {
        area += (points[j].x * points[i].y) - (points[i].x * points[j].y);
    }
    return area / 2;
};

const pointInPolygon = (point, polygon) => {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i++) {
        const a = polygon[i];
        const b = polygon[j];
        const intersects = ((a.y > point.y) !== (b.y > point.y)) &&
            (point.x < (((b.x - a.x) * (point.y - a.y)) / (b.y - a.y)) + a.x);
        if (intersects) inside = !inside;
    }
    return inside;
};

const orientLoops = loops => {
    const areas = loops.map(signedArea);
    return loops.map((loop, index) => {
        let depth = 0;
        for (let other = 0; other < loops.length; other++) {
            if (other === index) continue;
            if (pointInPolygon(loop[0], loops[other])) depth++;
        }
        const wantPositive = (depth % 2) === 0;
        if ((areas[index] > 0) !== wantPositive) {
            return loop.slice()
                .reverse();
        }
        return loop;
    });
};

const edgePoint = (edge, x, y, values, threshold) => {
    const a = values[0];
    const b = values[1];
    const c = values[2];
    const d = values[3];
    let t = 0.5;
    if (edge === 0) {
        if (b !== a) t = (threshold - a) / (b - a);
        return [x + Math.max(0, Math.min(1, t)), y];
    }
    if (edge === 1) {
        if (c !== b) t = (threshold - b) / (c - b);
        return [x + 1, y + Math.max(0, Math.min(1, t))];
    }
    if (edge === 2) {
        if (c !== d) t = (threshold - d) / (c - d);
        return [x + Math.max(0, Math.min(1, t)), y + 1];
    }
    if (d !== a) t = (threshold - a) / (d - a);
    return [x, y + Math.max(0, Math.min(1, t))];
};

const buildContours = (grid, width, height, threshold) => {
    const segments = [];
    const stride = width + 2;
    const addSegment = (p, q) => {
        if (Math.abs(p[0] - q[0]) < 1e-9 && Math.abs(p[1] - q[1]) < 1e-9) return;
        segments.push({p, q, used: false});
    };
    for (let gy = -1; gy < height; gy++) {
        for (let gx = -1; gx < width; gx++) {
            const row = gy + 1;
            const col = gx + 1;
            const a = grid[(row * stride) + col];
            const b = grid[(row * stride) + col + 1];
            const c = grid[((row + 1) * stride) + col + 1];
            const d = grid[((row + 1) * stride) + col];
            if (a <= 0 && b <= 0 && c <= 0 && d <= 0) continue;
            if (a >= threshold && b >= threshold && c >= threshold && d >= threshold) continue;
            const code = (a >= threshold ? 1 : 0) | (b >= threshold ? 2 : 0) |
                (c >= threshold ? 4 : 0) | (d >= threshold ? 8 : 0);
            if (code === 0 || code === 15) continue;
            const values = [a, b, c, d];
            let pairs;
            if (code === 5) {
                const centerIn = ((a + b + c + d) / 4) >= threshold;
                pairs = centerIn ? [[0, 1], [2, 3]] : [[3, 0], [1, 2]];
            } else if (code === 10) {
                const centerIn = ((a + b + c + d) / 4) >= threshold;
                pairs = centerIn ? [[3, 0], [1, 2]] : [[0, 1], [2, 3]];
            } else {
                pairs = EDGE_CASE_SEGMENTS[code];
            }
            if (!pairs) continue;
            for (const pair of pairs) {
                addSegment(
                    edgePoint(pair[0], gx, gy, values, threshold),
                    edgePoint(pair[1], gx, gy, values, threshold)
                );
            }
        }
    }
    if (!segments.length) return [];
    const keyOf = point => `${Math.round(point[0] * 1000)},${Math.round(point[1] * 1000)}`;
    const adjacency = new Map();
    segments.forEach((segment, index) => {
        for (const point of [segment.p, segment.q]) {
            const key = keyOf(point);
            if (!adjacency.has(key)) adjacency.set(key, []);
            adjacency.get(key)
                .push(index);
        }
    });
    const loops = [];
    for (let i = 0; i < segments.length; i++) {
        if (segments[i].used) continue;
        const startSegment = segments[i];
        const startKey = keyOf(startSegment.p);
        const loop = [startSegment.p];
        let current = startSegment.q;
        segments[i].used = true;
        let closed = false;
        for (let guard = 0; guard < segments.length + 1; guard++) {
            const currentKey = keyOf(current);
            if (currentKey === startKey) {
                closed = true;
                break;
            }
            loop.push(current);
            const attached = adjacency.get(currentKey) || [];
            let nextIndex = -1;
            for (const candidate of attached) {
                if (!segments[candidate].used) {
                    nextIndex = candidate;
                    break;
                }
            }
            if (nextIndex === -1) break;
            const nextSegment = segments[nextIndex];
            nextSegment.used = true;
            const nextPoint = keyOf(nextSegment.p) === currentKey ? nextSegment.q : nextSegment.p;
            current = nextPoint;
        }
        if (closed && loop.length >= 3) loops.push(loop);
    }
    return loops;
};

const measureWidth = (ctx, text, options) => {
    try {
        ctx.font = fontStyleFor(options);
        return ctx.measureText(text).width;
    } catch (error) {
        return 0;
    }
};

/**
 * Trace a text run drawn with the browser's own font stack into vector contours.
 * @param {string} text Text to draw (one grapheme cluster works best).
 * @param {object} options Options.
 * @param {string} options.fontFamily CSS font-family list.
 * @param {number} options.fontSize Font size in local units.
 * @param {number|string} [options.fontWeight=400] CSS font weight.
 * @param {number} options.x Local x coordinate of the run's start.
 * @param {number} options.y Local baseline y coordinate.
 * @return {?{contours: Array<Array<{x: number, y: number}>>, advance: number}} Result or null.
 */
const traceTextWithCanvas = (text, options) => {
    const ctx = getContext();
    if (!ctx || !text) return null;
    if (!/\S/.test(text)) {
        return {contours: [], advance: measureWidth(ctx, text, options)};
    }
    const fontSize = Math.max(1, options.fontSize);
    const scale = Math.max(2, Math.min(8, 160 / Math.max(fontSize, 1)));
    const scaledSize = fontSize * scale;
    const traceOptions = {
        fontFamily: options.fontFamily,
        fontSize: scaledSize,
        fontWeight: options.fontWeight
    };
    ctx.font = fontStyleFor(traceOptions);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    let metrics;
    try {
        metrics = ctx.measureText(text);
    } catch (error) {
        return null;
    }
    const width = metrics.width || (scaledSize * Math.max(1, text.length));
    const leftExtent = Math.max(0, metrics.actualBoundingBoxLeft || 0) + 4;
    const rightExtent = Math.max(width, metrics.actualBoundingBoxRight || width) + 4;
    const ascent = Math.max(scaledSize * 0.8, metrics.actualBoundingBoxAscent || 0) + 4;
    const descent = Math.max(scaledSize * 0.25, metrics.actualBoundingBoxDescent || 0) + 4;
    const canvasWidth = Math.max(2, Math.ceil(leftExtent + rightExtent));
    const canvasHeight = Math.max(2, Math.ceil(ascent + descent));
    if (canvasWidth * canvasHeight > 4000000) return null;
    sharedCanvas.width = canvasWidth;
    sharedCanvas.height = canvasHeight;
    ctx.font = fontStyleFor(traceOptions);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);
    ctx.fillStyle = '#000000';
    const drawX = leftExtent;
    const drawY = ascent;
    try {
        ctx.fillText(text, drawX, drawY);
    } catch (error) {
        return null;
    }
    const image = ctx.getImageData(0, 0, canvasWidth, canvasHeight);
    const alpha = image.data;
    const stride = canvasWidth + 2;
    const grid = new Float32Array((canvasWidth + 2) * (canvasHeight + 2));
    for (let y = 0; y < canvasHeight; y++) {
        for (let x = 0; x < canvasWidth; x++) {
            grid[((y + 1) * stride) + (x + 1)] = alpha[(((y * canvasWidth) + x) * 4) + 3];
        }
    }
    const loops = buildContours(grid, canvasWidth, canvasHeight, 127.5);
    const tolerance = 0.6 / scale;
    const localLoops = loops.map(loop => {
        const local = loop.map(point => ({
            x: options.x + (((point[0] + 0.5) - drawX) / scale),
            y: options.y + (((point[1] + 0.5) - drawY) / scale)
        }));
        return simplifyClosed(local, tolerance);
    }).filter(loop => loop.length >= 3);
    return {
        contours: orientLoops(localLoops),
        advance: width / scale
    };
};

export {
    traceTextWithCanvas
};
