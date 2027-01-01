import paper from '@turbowarp/paper';
import {getSelectedRootItems, setItemSelection} from '../selection';
import {isItemEditable} from '../locking';
import {CENTER} from '../view';
import {ensureClockwise} from '../math';

/* Selection / inspector -------------------------------------------------- */

const selectionBounds = roots => {
    if (!roots.length) return null;
    let bounds = null;
    for (const item of roots) {
        bounds = bounds ? bounds.unite(item.bounds) : item.bounds.clone();
    }
    return bounds;
};

const round = (value, digits = 2) => {
    if (!Number.isFinite(value)) return 0;
    const factor = Math.pow(10, digits);
    const rounded = Math.round(value * factor) / factor;
    return Object.is(rounded, -0) ? 0 : rounded;
};

/**
 * Whether a layer has its aspect ratio locked. The lock is stored on the item's data so it
 * belongs to that layer and survives undo/redo snapshots.
 * @param {paper.Item} item Layer item.
 * @return {boolean} True when the layer's width/height ratio is locked.
 */
const isAspectRatioLocked = item => Boolean(item && item.data && item.data.lockAspectRatio);

/**
 * Describe the current selection for the inspector fields.
 * X/Y use Scratch's stage coordinates: origin at the artboard centre, Y pointing up.
 * @return {object} Selection summary for the inspector.
 */
const getSelectionInfo = () => {
    const roots = getSelectedRootItems();
    const bounds = selectionBounds(roots);
    if (!bounds) {
        return {
            count: 0,
            rootCount: 0,
            x: 0,
            y: 0,
            width: 0,
            height: 0,
            lockAspectRatio: false,
            canAlign: false,
            canDistribute: false,
            canBoolean: false
        };
    }
    return {
        count: roots.length,
        rootCount: roots.length,
        x: round(bounds.center.x - CENTER.x),
        y: round(CENTER.y - bounds.center.y),
        width: round(bounds.width),
        height: round(bounds.height),
        lockAspectRatio: roots.length > 0 && roots.every(item => isAspectRatioLocked(item)),
        canAlign: roots.length > 0,
        canDistribute: roots.length >= 3,
        canBoolean: roots.length >= 2
    };
};

/* Transform -------------------------------------------------------------- */

/**
 * Toggle the aspect-ratio lock on every selected top-level layer.
 * @return {boolean} True when there was a selection and its lock state changed.
 */
const toggleAspectRatioLock = () => {
    const roots = getSelectedRootItems();
    if (!roots.length) return false;
    const next = !roots.every(item => isAspectRatioLocked(item));
    for (const item of roots) {
        if (!item.data) item.data = {};
        item.data.lockAspectRatio = next;
    }
    return true;
};

/**
 * Run a transform on the selected root items as one unit, then put the items back where
 * they were in the z order. Paper's Group applies rotate/scale around a shared centre,
 * which is what a multi-selection transform should do.
 * @param {function} transform Receives the temporary group and edits it in place.
 * @return {boolean} Whether there was a selection and the transform succeeded.
 */
const withSelectionGroup = transform => {
    const roots = getSelectedRootItems();
    if (!roots.length) return false;
    const layer = roots[0].parent;
    const indices = roots.map(item => item.index);
    const group = new paper.Group(roots);
    let succeeded = true;
    try {
        transform(group);
    } catch (error) {
        succeeded = false;
    }
    ensureClockwise(group);
    for (let i = 0; i < roots.length; i++) {
        layer.insertChild(indices[i], roots[i]);
    }
    group.remove();
    return succeeded;
};

const translateSelection = (dx, dy) => {
    if (!dx && !dy) return false;
    const roots = getSelectedRootItems();
    if (!roots.length) return false;
    for (const item of roots) item.translate(dx, dy);
    return true;
};

/**
 * Move the selection so its bounding box is centred on the artboard.
 * @return {boolean} Whether anything moved.
 */
const centerSelection = () => {
    const roots = getSelectedRootItems();
    const bounds = selectionBounds(roots);
    if (!bounds) return false;
    return translateSelection(CENTER.x - bounds.center.x, CENTER.y - bounds.center.y);
};

const alignSelection = action => {
    const roots = getSelectedRootItems();
    if (!roots.length) return false;
    const union = selectionBounds(roots);
    if (!union) return false;

    if (action === 'distributeH' || action === 'distributeV') {
        if (roots.length < 3) return false;
        const horizontal = action === 'distributeH';
        const sorted = roots.slice().sort((a, b) => (
            horizontal ? a.bounds.left - b.bounds.left : a.bounds.top - b.bounds.top
        ));
        const totalSize = sorted.reduce((sum, item) => (
            sum + (horizontal ? item.bounds.width : item.bounds.height)
        ), 0);
        const totalSpan = horizontal ? union.width : union.height;
        const gap = (totalSpan - totalSize) / (sorted.length - 1);
        let cursor = horizontal ? union.left : union.top;
        for (const item of sorted) {
            const bounds = item.bounds;
            const dx = horizontal ? cursor - bounds.left : 0;
            const dy = horizontal ? 0 : cursor - bounds.top;
            if (dx || dy) item.translate(dx, dy);
            cursor += (horizontal ? bounds.width : bounds.height) + gap;
        }
        return true;
    }

    let moved = false;
    for (const item of roots) {
        const bounds = item.bounds;
        let dx = 0;
        let dy = 0;
        switch (action) {
        case 'left':
            dx = union.left - bounds.left;
            break;
        case 'centreX':
            dx = union.center.x - bounds.center.x;
            break;
        case 'right':
            dx = union.right - bounds.right;
            break;
        case 'top':
            dy = union.top - bounds.top;
            break;
        case 'centreY':
            dy = union.center.y - bounds.center.y;
            break;
        case 'bottom':
            dy = union.bottom - bounds.bottom;
            break;
        default:
            return false;
        }
        if (Math.abs(dx) > 1e-6 || Math.abs(dy) > 1e-6) {
            item.translate(dx, dy);
            moved = true;
        }
    }
    return moved;
};

/**
 * Commit one field from the transform grid. Values are in Scratch stage terms for X/Y
 * and in document units for size.
 * @param {string} field One of x, y, width, height.
 * @param {number} value New value from the input.
 * @return {boolean} Whether the artwork changed.
 */
const applyTransformField = (field, value) => {
    if (!Number.isFinite(value)) return false;
    const roots = getSelectedRootItems();
    const bounds = selectionBounds(roots);
    if (!bounds) return false;
    const lockAspectRatio = roots.every(item => isAspectRatioLocked(item));

    switch (field) {
    case 'x':
        return translateSelection((CENTER.x + value) - bounds.center.x, 0);
    case 'y':
        return translateSelection(0, (CENTER.y - value) - bounds.center.y);
    case 'width': {
        if (value <= 0 || bounds.width <= 1e-6) return false;
        const factor = value / bounds.width;
        if (Math.abs(factor - 1) < 1e-6) return false;
        return withSelectionGroup(group => {
            group.scale(factor, lockAspectRatio ? factor : 1, bounds.center);
        });
    }
    case 'height': {
        if (value <= 0 || bounds.height <= 1e-6) return false;
        const factor = value / bounds.height;
        if (Math.abs(factor - 1) < 1e-6) return false;
        return withSelectionGroup(group => {
            group.scale(lockAspectRatio ? factor : 1, factor, bounds.center);
        });
    }
    default:
        return false;
    }
};

/* Boolean operations ----------------------------------------------------- */

/**
 * Flatten a root item into unparented path clones carrying their full global transform.
 * The clones are what the boolean helpers operate on, so the originals stay untouched
 * until a usable result exists.
 * @param {paper.Item} item Root item to flatten.
 * @return {Array<paper.PathItem>} Untransformed path clones.
 */
const flattenPathClones = item => {
    if (item instanceof paper.Group) {
        return [].concat(...item.children.map(flattenPathClones));
    }
    if (!(item instanceof paper.PathItem)) return [];
    const clone = item.clone({insert: false});
    if (item.parent && !(item.parent instanceof paper.Layer)) {
        clone.matrix = item.getGlobalMatrix(true).clone();
    }
    return [clone];
};

const operandOf = root => {
    const leaves = flattenPathClones(root);
    if (!leaves.length) return null;
    let combined = leaves[0];
    for (let i = 1; i < leaves.length; i++) {
        combined = combined.unite(leaves[i], {insert: false});
        if (!combined) return null;
    }
    return combined;
};

const combineAll = (operands, operation) => {
    let result = operands[0];
    for (let i = 1; i < operands.length; i++) {
        if (!result) return null;
        result = result[operation](operands[i], {insert: false});
    }
    return result;
};

const isUsablePath = path => Boolean(path) && (
    Math.abs(path.area || 0) > 1e-6 ||
    (path.children && path.children.length > 0)
);

const copyStyleOnto = (target, source) => {
    if (!target || !source) return;
    target.copyAttributes(source, true /* excludeMatrix */);
    target.data = {};
    target.selected = false;
    target.fullySelected = false;
};

/**
 * Insert freshly computed results above the topmost operand, then drop the operands.
 * @param {Array<paper.Item>} roots Operands that were combined.
 * @param {Array<object>} outputs Entries of {item, style} to insert in order.
 * @return {Array<paper.Item>} Inserted items.
 */
const replaceRoots = (roots, outputs) => {
    const anchor = roots[roots.length - 1];
    let previous = anchor;
    const inserted = [];
    for (const entry of outputs) {
        const item = entry.item;
        if (!item) continue;
        if (entry.style) copyStyleOnto(item, entry.style);
        item.insertAbove(previous);
        previous = item;
        inserted.push(item);
    }
    for (const root of roots) {
        if (root.parent) root.remove();
    }
    paper.project.deselectAll();
    for (const item of inserted) setItemSelection(item, true, true);
    return inserted;
};

const BOOLEAN_OPS = ['union', 'subtract', 'intersect', 'exclude', 'divide', 'trim', 'crop', 'minusBack'];

/**
 * Apply one of Gandi's boolean / pathfinder operations to the selected root items.
 * @param {string} operation union | subtract | intersect | exclude | divide | trim | crop | minusBack
 * @return {boolean} Whether an operation was performed.
 */
const applyBooleanOperation = operation => {
    if (BOOLEAN_OPS.indexOf(operation) === -1) return false;
    const roots = getSelectedRootItems();
    if (roots.length < 2) return false;
    if (operation === 'divide' && roots.length !== 2) return false;

    let operands;
    try {
        operands = roots.map(operandOf);
    } catch (error) {
        return false;
    }
    if (operands.some(operand => !operand)) return false;

    try {
        if (operation === 'trim') {
            const outputs = [];
            for (let i = 0; i < roots.length; i++) {
                const above = operands.slice(i + 1);
                let result = operands[i];
                if (above.length) {
                    const combined = combineAll(above, 'unite');
                    if (!combined) continue;
                    result = result.subtract(combined, {insert: false});
                }
                if (isUsablePath(result)) outputs.push({item: result, style: operands[i]});
            }
            if (!outputs.length) return false;
            replaceRoots(roots, outputs);
            return true;
        }

        if (operation === 'crop') {
            const result = combineAll(operands, 'intersect');
            if (!isUsablePath(result)) return false;
            replaceRoots(roots, [{item: result, style: operands[0]}]);
            return true;
        }

        if (operation === 'minusBack') {
            const below = combineAll(operands.slice(0, -1), 'unite');
            if (!below) return false;
            const topOperand = operands[operands.length - 1];
            const result = topOperand.subtract(below, {insert: false});
            if (!isUsablePath(result)) return false;
            replaceRoots(roots, [{item: result, style: topOperand}]);
            return true;
        }

        if (operation === 'divide') {
            const [a, b] = operands;
            const pieces = [];
            const partA = a.subtract(b, {insert: false});
            const shared = a.intersect(b, {insert: false});
            const partB = b.subtract(a, {insert: false});
            if (isUsablePath(partA)) pieces.push({item: partA, style: a});
            if (isUsablePath(shared)) pieces.push({item: shared, style: a});
            if (isUsablePath(partB)) pieces.push({item: partB, style: b});
            if (!pieces.length) return false;
            replaceRoots(roots, pieces);
            return true;
        }

        let result = null;
        switch (operation) {
        case 'union':
            result = combineAll(operands, 'unite');
            break;
        case 'subtract': {
            const above = combineAll(operands.slice(1), 'unite');
            result = above ? operands[0].subtract(above, {insert: false}) : null;
            break;
        }
        case 'intersect':
            result = combineAll(operands, 'intersect');
            break;
        case 'exclude':
            result = combineAll(operands, 'exclude');
            break;
        default:
            return false;
        }
        if (!isUsablePath(result)) return false;
        replaceRoots(roots, [{item: result, style: operands[0]}]);
        return true;
    } catch (error) {
        return false;
    }
};

/* Layers / selection ----------------------------------------------------- */

const getItemKind = item => {
    if (item instanceof paper.PointText) return 'text';
    if (item instanceof paper.Raster) return 'raster';
    if (item instanceof paper.CompoundPath) return 'compound';
    if (item instanceof paper.Group) return 'group';
    if (item.data && Array.isArray(item.data.cornerRadii)) return 'roundedRect';
    return 'path';
};

/**
 * Custom name for a layer. Unnamed layers return an empty string; the panel supplies a
 * localized placeholder for their kind (text layers preview their content instead).
 * @param {paper.Item} item Layer item.
 * @return {string} Custom name or text preview, empty when the item has none.
 */
const describeItem = item => {
    if (!item) return '';
    if (item.name) return item.name;
    if (item instanceof paper.PointText) {
        const content = typeof item.content === 'string' ? item.content.trim() : '';
        return content ? content.slice(0, 14) : '';
    }
    return '';
};

/**
 * Top-level items of the painting layer shown in the layer list. Unlike
 * getAllSelectableRootItems() this does not require item.data to exist, because paths coming
 * from an imported SVG have no data object until something touches them.
 * @return {Array<paper.Item>} Root items in paint order.
 */
const getLayerRootItems = () => {
    const roots = [];
    for (const layer of paper.project.layers) {
        if (!layer.data || !layer.data.isPaintingLayer) continue;
        for (const child of layer.children) {
            if (child.guide) continue;
            if (child.data && child.data.isHelperItem) continue;
            roots.push(child);
        }
    }
    return roots;
};

const getLayerList = (options = {}) => {
    const expanded = Array.isArray(options.expanded) ? options.expanded : [];
    const selectedIds = new Set(getSelectedRootItems().map(item => item.id));
    const rows = [];
    const visit = (item, depth) => {
        const isGroup = item instanceof paper.Group;
        const children = isGroup && item.children ? item.children : [];
        const hasChildren = children.length > 0;
        const isExpanded = hasChildren && expanded.indexOf(item.id) !== -1;
        rows.push({
            id: item.id,
            item,
            label: describeItem(item),
            kind: getItemKind(item),
            depth,
            hasChildren,
            expanded: isExpanded,
            visible: item.visible !== false,
            locked: Boolean(item.locked),
            selected: selectedIds.has(item.id)
        });
        if (isExpanded) {
            const childItems = children
                .slice()
                .reverse();
            for (const child of childItems) {
                if (child.guide || (child.data && child.data.isHelperItem)) continue;
                visit(child, depth + 1);
            }
        }
    };
    const roots = getLayerRootItems().slice()
        .reverse();
    for (const root of roots) visit(root, 0);
    return rows;
};

const findLayerItem = id => {
    const targetId = String(id);
    const walk = items => {
        for (const item of items) {
            if (item.guide || (item.data && item.data.isHelperItem)) continue;
            if (String(item.id) === targetId) return item;
            if (item.children && item.children.length) {
                const found = walk(item.children);
                if (found) return found;
            }
        }
        return null;
    };
    for (const layer of paper.project.layers) {
        if (!layer.data || !layer.data.isPaintingLayer) continue;
        const found = walk(layer.children);
        if (found) return found;
    }
    return null;
};

const getTopLevelRoot = item => {
    let root = item;
    while (root.parent && !(root.parent instanceof paper.Layer)) {
        root = root.parent;
    }
    return root;
};

/**
 * Select an item from the layer list (optionally toggling it into a multi-selection).
 * Selecting a child of a group selects its top-level root, matching how the rest of the
 * editor's selection works.
 * @param {number|string} id Paper item id.
 * @param {boolean} additive Keep the other selected items and toggle this one.
 * @return {boolean} True when the item exists and the selection was updated.
 */
const selectRootItemById = (id, additive) => {
    const found = findLayerItem(id);
    if (!found) return false;
    const target = getTopLevelRoot(found);
    if (!isItemEditable(target)) return false;
    let next;
    if (additive) {
        next = getSelectedRootItems();
        const index = next.indexOf(target);
        if (index >= 0) {
            next = next.filter(item => item !== target);
        } else {
            next = next.concat(target).sort((a, b) => a.index - b.index);
        }
    } else {
        next = [target];
    }
    paper.project.deselectAll();
    for (const item of next) setItemSelection(item, true, true);
    return true;
};

const toggleItemVisible = id => {
    const item = findLayerItem(id);
    if (!item) return false;
    item.visible = item.visible === false;
    return true;
};

const toggleItemLocked = id => {
    const item = findLayerItem(id);
    if (!item) return false;
    item.locked = !item.locked;
    if (item.locked) {
        paper.project.deselectAll();
    }
    return true;
};

/**
 * Rename one layer (sets the paper item's name). An empty name falls back to the automatic
 * label based on the item type.
 * @param {number|string} id Paper item id.
 * @param {?string} name New name, or null to clear it.
 * @return {boolean} True when the item exists.
 */
const renameLayerItem = (id, name) => {
    const item = findLayerItem(id);
    if (!item) return false;
    const trimmed = typeof name === 'string' ? name.trim() : '';
    item.name = trimmed || null;
    return true;
};

const deleteSelectedRoots = () => {
    const roots = getSelectedRootItems();
    if (!roots.length) return false;
    for (const item of roots) item.remove();
    paper.project.deselectAll();
    return true;
};

export {
    alignSelection,
    applyBooleanOperation,
    applyTransformField,
    centerSelection,
    deleteSelectedRoots,
    describeItem,
    getLayerList,
    getLayerRootItems,
    getSelectionInfo,
    isAspectRatioLocked,
    renameLayerItem,
    selectRootItemById,
    selectionBounds,
    toggleAspectRatioLock,
    toggleItemLocked,
    toggleItemVisible,
    BOOLEAN_OPS
};
