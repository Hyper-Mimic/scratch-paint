import paper from '@turbowarp/paper';
import {getSelectedRootItems} from '../selection';
import {getLayerRootItems} from './gandi-actions';
import withFastStyleExport from '../fast-svg';

const EXPORT_PADDING = 2;
const SVG_NS = 'http://www.w3.org/2000/svg';

const downloadBlob = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Revoking immediately can cancel the download in some browsers; wait a moment.
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
};

const sanitizeFileName = name => {
    const trimmed = typeof name === 'string' ? name.trim() : '';
    if (!trimmed) return 'costume';
    return trimmed.replace(/[\\/:*?"<>|]/g, '_');
};

const boundsOfItem = item => {
    try {
        if (typeof item.getDrawnBounds === 'function') return item.getDrawnBounds();
    } catch (error) {
        // Fall through to the stroke bounds.
    }
    try {
        if (typeof item.getStrokeBounds === 'function') return item.getStrokeBounds();
    } catch (error) {
        // Fall through to the regular bounds.
    }
    return item.bounds;
};

/**
 * Clone the artwork to export (the selection if there is one, otherwise the whole painting
 * layer), measure its bounds with a small padding and serialize the clones into an SVG DOM
 * node. The originals are never touched.
 * @return {?object} {bounds, node, hasSelection, cleanup}
 */
const buildExportScene = () => {
    const selected = getSelectedRootItems().filter(item =>
        item && item.visible !== false && !item.guide);
    const hasSelection = selected.length > 0;
    const sources = (hasSelection ? selected : getLayerRootItems()).filter(item =>
        item && item.visible !== false && !item.guide);
    if (!sources.length) return null;

    let bounds = null;
    let clones;
    try {
        clones = sources.map(item => item.clone({insert: false}));
    } catch (error) {
        return null;
    }
    for (const clone of clones) {
        const rect = boundsOfItem(clone);
        if (!rect || !Number.isFinite(rect.x) || !Number.isFinite(rect.y) ||
            rect.width <= 0 || rect.height <= 0) {
            continue;
        }
        bounds = bounds ? bounds.unite(rect) : rect.clone();
    }
    if (!bounds || bounds.width <= 0 || bounds.height <= 0) return null;

    const padded = new paper.Rectangle(
        bounds.x - EXPORT_PADDING,
        bounds.y - EXPORT_PADDING,
        bounds.width + (EXPORT_PADDING * 2),
        bounds.height + (EXPORT_PADDING * 2)
    );

    let node = null;
    let group = null;
    try {
        group = new paper.Group(clones);
        group.remove();
        node = withFastStyleExport([group], () => group.exportSVG({precision: 4}));
    } catch (error) {
        node = null;
    }
    return {
        bounds: padded,
        node,
        hasSelection,
        cleanup: () => {
            if (group && group.parent) group.remove();
        }
    };
};

/**
 * Wrap the exported paper node in a root <svg> with size and viewBox matching the padded
 * content bounds.
 * @param {object} scene Result of buildExportScene.
 * @param {number} width Pixel width written to the root svg.
 * @param {number} height Pixel height written to the root svg.
 * @return {string} SVG markup.
 */
const serializeScene = (scene, width, height) => {
    const {bounds, node} = scene;
    const root = document.createElementNS(SVG_NS, 'svg');
    root.setAttribute('xmlns', SVG_NS);
    root.setAttribute('version', '1.1');
    root.setAttribute('width', String(width));
    root.setAttribute('height', String(height));
    root.setAttribute('viewBox', `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`);
    if (node) {
        if (node.nodeName && node.nodeName.toLowerCase() === 'svg') {
            // exportDefinitions() wraps the content in <svg> when gradients/clips are used;
            // lift its children (defs + content) into the root so the viewBox applies to them.
            while (node.firstChild) root.appendChild(node.firstChild);
        } else {
            root.appendChild(node);
        }
    }
    return new XMLSerializer().serializeToString(root);
};

const rasterizeSvg = (svgString, width, height) => new Promise(resolve => {
    let img;
    try {
        img = new Image();
    } catch (error) {
        resolve(null);
        return;
    }
    img.onload = () => {
        try {
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(width));
            canvas.height = Math.max(1, Math.round(height));
            const context = canvas.getContext('2d');
            if (!context) {
                resolve(null);
                return;
            }
            context.drawImage(img, 0, 0, canvas.width, canvas.height);
            if (typeof canvas.toBlob === 'function') {
                canvas.toBlob(blob => resolve(blob), 'image/png');
            } else {
                resolve(null);
            }
        } catch (error) {
            resolve(null);
        }
    };
    img.onerror = () => resolve(null);
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`;
});

const NORMALIZED_SCALES = [1, 2, 4];

/**
 * Export the selection (or the whole artwork) as SVG or PNG and trigger a browser download.
 * @param {object} options Export settings.
 * @param {string} options.format 'png' or 'svg'.
 * @param {number} options.scale PNG scale factor: 1, 2 or 4.
 * @param {string} options.name Costume name used for the file name.
 * @return {Promise<boolean>} Whether a file was produced.
 */
const exportArtwork = async ({format, scale, name}) => {
    const scene = buildExportScene();
    if (!scene) return false;
    try {
        const baseName = sanitizeFileName(name);
        const stem = scene.hasSelection ? `${baseName}-selected` : baseName;
        if (format === 'svg') {
            const svg = serializeScene(scene, scene.bounds.width, scene.bounds.height);
            downloadBlob(
                new Blob([svg], {type: 'image/svg+xml;charset=utf-8'}),
                `${stem}.svg`
            );
            return true;
        }
        const numericScale = Number(scale);
        const normalizedScale = NORMALIZED_SCALES.includes(numericScale) ? numericScale : 1;
        const width = scene.bounds.width * normalizedScale;
        const height = scene.bounds.height * normalizedScale;
        const svg = serializeScene(scene, width, height);
        const blob = await rasterizeSvg(svg, width, height);
        if (!blob) return false;
        downloadBlob(blob, `${stem}${normalizedScale === 1 ? '' : `@${normalizedScale}x`}.png`);
        return true;
    } catch (error) {
        return false;
    } finally {
        scene.cleanup();
    }
};

export {
    exportArtwork
};
