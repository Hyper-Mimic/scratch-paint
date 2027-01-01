import paper from '@turbowarp/paper';
import withFastStyleExport from '../fast-svg';

const SVG_NS = 'http://www.w3.org/2000/svg';
const THUMB_SIZE = 22;
const THUMB_PADDING_RATIO = 0.12;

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
 * Render one paper item alone into a small SVG data URI, used as the layer list thumbnail
 * (same idea as Gandi 3's layer thumbnails: the item fitted into a 22px square with a little
 * padding, transparent background so the checkerboard shows through).
 * @param {paper.Item} item Layer item to preview.
 * @return {?string} Data URI, or null when the item has no drawable bounds.
 */
const createItemThumbnail = item => {
    if (!item || typeof document === 'undefined') return null;
    let group = null;
    try {
        const clone = item.clone({insert: false});
        const bounds = boundsOfItem(clone);
        if (!bounds || !Number.isFinite(bounds.x) || !Number.isFinite(bounds.y) ||
            bounds.width <= 0 || bounds.height <= 0) {
            return null;
        }
        let node = null;
        try {
            group = new paper.Group([clone]);
            group.remove();
            node = withFastStyleExport([group], () => group.exportSVG({precision: 2}));
        } catch (error) {
            node = null;
        }
        if (!node) return null;
        const pad = Math.max(bounds.width, bounds.height) * THUMB_PADDING_RATIO;
        const root = document.createElementNS(SVG_NS, 'svg');
        root.setAttribute('xmlns', SVG_NS);
        root.setAttribute('width', String(THUMB_SIZE));
        root.setAttribute('height', String(THUMB_SIZE));
        root.setAttribute(
            'viewBox',
            `${bounds.x - pad} ${bounds.y - pad} ${bounds.width + (pad * 2)} ${bounds.height + (pad * 2)}`
        );
        root.setAttribute('preserveAspectRatio', 'xMidYMid meet');
        if (node.nodeName && node.nodeName.toLowerCase() === 'svg') {
            while (node.firstChild) root.appendChild(node.firstChild);
        } else {
            root.appendChild(node);
        }
        const markup = new XMLSerializer().serializeToString(root);
        return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
    } catch (error) {
        return null;
    }
};

/**
 * Cache of generated thumbnails, keyed by the paper item. A thumbnail is only rebuilt when the
 * item's bounds, colours or basic content signature change, so panel re-renders (selection
 * changes, view updates after a drag) cost nothing for untouched layers.
 */
const thumbnailCache = new WeakMap();

const colourSignature = colour => {
    if (!colour) return '';
    try {
        if (colour.type === 'gradient' && colour.gradient && colour.gradient.stops) {
            return `g:${colour.gradient.stops.map(stop => (
                stop.color && typeof stop.color.toCSS === 'function' ? stop.color.toCSS(true) : ''
            )).join(',')}`;
        }
        return typeof colour.toCSS === 'function' ? colour.toCSS(true) : '';
    } catch (error) {
        return '';
    }
};

const signatureOfItem = item => {
    if (!item) return '';
    const bounds = boundsOfItem(item);
    if (!bounds) return '';
    const parts = [
        bounds.x.toFixed(2),
        bounds.y.toFixed(2),
        bounds.width.toFixed(2),
        bounds.height.toFixed(2),
        item.visible === false ? '0' : '1',
        String(typeof item.opacity === 'number' ? item.opacity : 1),
        colourSignature(item.fillColor),
        colourSignature(item.strokeColor)
    ];
    if (item.children) parts.push(`c${item.children.length}`);
    if (typeof item.content === 'string') parts.push(item.content);
    return parts.join('|');
};

/**
 * Look up a layer thumbnail without doing any expensive work.
 * @param {paper.Item} item Layer item.
 * @return {{url: ?string, pending: boolean}} Cached data URI (possibly from an older
 *     signature) and whether a regenerated one is needed.
 */
const getItemThumbnail = item => {
    const signature = signatureOfItem(item);
    const cached = thumbnailCache.get(item);
    if (cached && cached.signature === signature) {
        return {url: cached.url, pending: false};
    }
    return {url: cached ? cached.url : null, pending: true};
};

/**
 * Regenerate the thumbnail for one item and store it in the cache.
 * @param {paper.Item} item Layer item.
 * @return {boolean} True if the cached entry changed.
 */
const generateItemThumbnail = item => {
    if (!item) return false;
    const signature = signatureOfItem(item);
    const cached = thumbnailCache.get(item);
    if (cached && cached.signature === signature) return false;
    const url = createItemThumbnail(item);
    if (!url) return false;
    thumbnailCache.set(item, {signature, url});
    return true;
};

export {
    createItemThumbnail,
    getItemThumbnail,
    generateItemThumbnail
};
