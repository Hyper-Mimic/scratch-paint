import paper from '@turbowarp/paper';

// paper.js's built-in SVG importer creates a PointText from a <text> element but ignores
// its x / y attributes and flattens every <tspan> into separate lines. This module rebuilds
// SVG text nodes with their real anchor position, baseline, inline tspan runs and styles
// (including CSS classes from <style> blocks and the element's own transform attribute).

const DEFAULT_STYLE = {
    fontFamily: 'sans-serif',
    fontSize: 16,
    fontWeight: 'normal',
    fill: '#000000'
};

let measureContext = null;
const getMeasureContext = () => {
    if (measureContext) return measureContext;
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 8;
    measureContext = canvas.getContext('2d');
    return measureContext;
};

const getComputedValue = (node, name) => {
    try {
        const view = node.ownerDocument && node.ownerDocument.defaultView;
        if (!view || !view.getComputedStyle) return null;
        const style = view.getComputedStyle(node, '');
        const value = style && style.getPropertyValue(name);
        return value || null;
    } catch (error) {
        return null;
    }
};

const getInlineStyle = (node, name) => {
    if (!node.style || typeof node.style.getPropertyValue !== 'function') return null;
    const value = node.style.getPropertyValue(name);
    return value || null;
};

const readAttribute = (node, name) => {
    if (!node || node.nodeType !== 1) return null;
    const inline = getInlineStyle(node, name);
    if (inline) return inline;
    const attr = node.getAttribute && node.getAttribute(name);
    return attr || null;
};

const readInheritedAttribute = (node, name) => {
    let current = node;
    while (current && current.nodeType === 1) {
        const value = readAttribute(current, name);
        if (value) return value;
        if (current.nodeName.toLowerCase() === 'svg') break;
        current = current.parentNode;
    }
    return null;
};

// Computed style resolves presentation attributes, CSS classes from <style> blocks and
// inheritance in one step; fall back to attribute walking when it is unavailable.
const readStyleValue = (node, name) => getComputedValue(node, name) || readInheritedAttribute(node, name);

const parseFontSize = (value, fallback) => {
    if (!value) return fallback;
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const resolveStyle = (node, parentStyle) => ({
    fontFamily: readStyleValue(node, 'font-family') || parentStyle.fontFamily,
    fontSize: parseFontSize(readStyleValue(node, 'font-size'), parentStyle.fontSize),
    fontWeight: readStyleValue(node, 'font-weight') || parentStyle.fontWeight,
    fill: readStyleValue(node, 'fill') || parentStyle.fill
});

const fontStringFor = style => (
    `${style.fontWeight || 'normal'} ${style.fontSize}px ${style.fontFamily}`
);

const measureText = (text, style) => {
    const ctx = getMeasureContext();
    if (!ctx) return text.length * style.fontSize * 0.6;
    try {
        ctx.font = fontStringFor(style);
        return ctx.measureText(text).width;
    } catch (error) {
        return text.length * style.fontSize * 0.6;
    }
};

const middleBaselineOffset = style => {
    const ctx = getMeasureContext();
    if (!ctx) return style.fontSize * 0.25;
    try {
        ctx.font = fontStringFor(style);
        const metrics = ctx.measureText('x');
        const xHeight = metrics.actualBoundingBoxAscent;
        if (Number.isFinite(xHeight) && xHeight > 0) return xHeight / 2;
    } catch (error) {
        // Fall through to the em-based estimate.
    }
    return style.fontSize * 0.26;
};

const hasPositionedTspan = node => {
    for (const child of node.childNodes) {
        if (child.nodeType !== 1) continue;
        if (child.nodeName.toLowerCase() !== 'tspan') return true;
        if (child.children && child.children.length > 0) return true;
        for (const name of ['x', 'y', 'dx', 'dy']) {
            if (readAttribute(child, name)) return true;
        }
    }
    return false;
};

const collectRuns = (node, style, runs) => {
    for (const child of node.childNodes) {
        if (child.nodeType === 3) {
            const collapsed = child.nodeValue.replace(/\s+/g, ' ');
            if (collapsed) runs.push({text: collapsed, style});
        } else if (child.nodeType === 1 && child.nodeName.toLowerCase() === 'tspan') {
            collectRuns(child, resolveStyle(child, style), runs);
        }
    }
};

const trimRuns = runs => {
    const trimmed = runs.slice();
    while (trimmed.length && !trimmed[0].text.trim()) {
        trimmed.shift();
    }
    while (trimmed.length && !trimmed[trimmed.length - 1].text.trim()) {
        trimmed.pop();
    }
    if (!trimmed.length) return trimmed;
    trimmed[0] = {
        text: trimmed[0].text.replace(/^\s+/, ''),
        style: trimmed[0].style
    };
    const lastIndex = trimmed.length - 1;
    trimmed[lastIndex] = {
        text: trimmed[lastIndex].text.replace(/\s+$/, ''),
        style: trimmed[lastIndex].style
    };
    return trimmed.filter(run => run.text.length > 0);
};

const readNumber = (node, name, fallback) => {
    const value = readAttribute(node, name);
    if (value === null) return fallback;
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const parseTransform = value => {
    if (!value) return null;
    const matrix = new paper.Matrix();
    let matched = false;
    const parts = String(value).split(/\)\s*/g);
    for (const part of parts) {
        if (!part) continue;
        const pieces = part.split(/\(\s*/);
        if (pieces.length < 2) continue;
        const command = pieces[0].trim();
        const args = pieces[1].split(/[\s,]+/g)
            .map(parseFloat)
            .filter(number => !Number.isNaN(number));
        switch (command) {
        case 'matrix':
            if (args.length >= 6) {
                matrix.append(new paper.Matrix(args[0], args[1], args[2], args[3], args[4], args[5]));
                matched = true;
            }
            break;
        case 'translate':
            if (args.length >= 1) {
                matrix.translate(args[0], args[1] || 0);
                matched = true;
            }
            break;
        case 'scale':
            if (args.length >= 1) {
                matrix.scale(args[0], args.length > 1 ? args[1] : args[0]);
                matched = true;
            }
            break;
        case 'rotate':
            if (args.length >= 1) {
                matrix.rotate(args[0], args[1] || 0, args[2] || 0);
                matched = true;
            }
            break;
        case 'skewX':
            if (args.length >= 1) {
                matrix.skew(args[0], 0);
                matched = true;
            }
            break;
        case 'skewY':
            if (args.length >= 1) {
                matrix.skew(0, args[0]);
                matched = true;
            }
            break;
        default:
            break;
        }
    }
    return matched ? matrix : null;
};

/**
 * Build a paper.js item (PointText or a group of PointTexts for inline tspan runs) from an
 * SVG <text> element, preserving the anchor position, baseline and run styles. Returns null
 * when the node uses features this builder does not handle so the default importer is used.
 * @param {Element} node SVG <text> element currently attached to the import sandbox.
 * @return {?paper.Item} Positioned text item or group, or null to fall back.
 */
const createTextItemFromSvgNode = node => {
    if (!node || node.nodeName.toLowerCase() !== 'text') return null;
    if (hasPositionedTspan(node)) return null;

    const baseStyle = resolveStyle(node, DEFAULT_STYLE);
    if (baseStyle.fill && baseStyle.fill.indexOf('url(') === 0) return null;

    const runs = [];
    collectRuns(node, baseStyle, runs);
    const trimmedRuns = trimRuns(runs);
    if (!trimmedRuns.length) return null;

    const x = readNumber(node, 'x', 0);
    const y = readNumber(node, 'y', 0) + readNumber(node, 'dy', 0);
    const anchor = (readAttribute(node, 'text-anchor') || 'start').toLowerCase();
    const dominantBaseline = (readAttribute(node, 'dominant-baseline') || 'auto').toLowerCase();
    const centerVertically = dominantBaseline === 'middle' || dominantBaseline === 'central';
    const transform = parseTransform(readAttribute(node, 'transform'));

    const widths = trimmedRuns.map(run => measureText(run.text, run.style));
    const totalWidth = widths.reduce((sum, width) => sum + width, 0);
    let cursor = x;
    if (anchor === 'middle' || anchor === 'center') {
        cursor -= totalWidth / 2;
    } else if (anchor === 'end' || anchor === 'right') {
        cursor -= totalWidth;
    }

    const items = [];
    for (let i = 0; i < trimmedRuns.length; i++) {
        const run = trimmedRuns[i];
        const baseline = y + (centerVertically ? middleBaselineOffset(run.style) : 0);
        const item = new paper.PointText({
            insert: false,
            point: new paper.Point(cursor, baseline),
            content: run.text,
            font: run.style.fontFamily,
            fontSize: run.style.fontSize,
            fillColor: run.style.fill === 'none' ? null : run.style.fill
        });
        item.fontWeight = run.style.fontWeight;
        item.justification = 'left';
        if (transform) item.transform(transform);
        items.push(item);
        cursor += widths[i];
    }

    if (items.length === 1) return items[0];
    const group = new paper.Group({insert: false});
    for (const item of items) group.addChild(item);
    return group;
};

export {
    createTextItemFromSvgNode
};
