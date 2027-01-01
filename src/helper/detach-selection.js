import paper from '@turbowarp/paper';
import {getSelectedLeafItems} from './selection';

/**
 * Clone a style value (Color / Gradient / null) so the new path does not share state.
 * @param {?object} color Style value to clone.
 * @return {?object} Cloned value.
 */
const cloneStyleValue = color => {
    if (!color) return color;
    if (typeof color.clone === 'function') return color.clone();
    return color;
};

/**
 * Selected segment flags for a path. In reshape mode a path selected as a whole has no
 * individually selected anchors, in which case the whole path is the selection.
 * @param {paper.Path} path Path to inspect.
 * @return {!Array<boolean>} One flag per segment.
 */
const getSelectedFlags = path => {
    const flags = path.segments.map(segment => Boolean(segment.selected));
    if (flags.length > 0 && flags.indexOf(true) === -1) {
        return flags.map(() => true);
    }
    return flags;
};

/**
 * Group selected segments into one or more contiguous runs. A closed path may wrap
 * around its last segment to its first.
 * @param {!Array<boolean>} flags Selection flags per segment.
 * @param {boolean} closed Whether the source path is closed.
 * @return {!Array<!Array<number>>} Contiguous runs of segment indices.
 */
const getRuns = (flags, closed) => {
    const count = flags.length;
    let selectedCount = 0;
    for (const flag of flags) {
        if (flag) selectedCount++;
    }
    if (selectedCount === 0) return [];
    if (selectedCount === count) {
        const all = [];
        for (let i = 0; i < count; i++) {
            all.push(i);
        }
        return [all];
    }
    const runs = [];
    if (!closed) {
        let current = null;
        for (let i = 0; i < count; i++) {
            if (flags[i]) {
                if (!current) {
                    current = [];
                    runs.push(current);
                }
                current.push(i);
            } else {
                current = null;
            }
        }
        return runs;
    }
    // Find an unselected segment so a wrapped run is not split in two.
    let anchor = 0;
    while (anchor < count && flags[anchor]) {
        anchor++;
    }
    let current = null;
    for (let step = 1; step <= count; step++) {
        const index = (anchor + step) % count;
        if (flags[index]) {
            if (!current) {
                current = [];
                runs.push(current);
            }
            current.push(index);
        } else {
            current = null;
        }
    }
    return runs;
};

/**
 * Find the leaf paths with a detachable portion and the segment indices that make it up.
 * @return {!Array<{path: paper.Path, flags: !Array<boolean>, runs: !Array<!Array<number>>}>} Jobs.
 */
const getDetachJobs = () => {
    const jobs = [];
    const items = getSelectedLeafItems();
    for (const item of items) {
        if (!item.segments || item.segments.length < 2) continue;
        const flags = getSelectedFlags(item);
        const runs = getRuns(flags, item.closed).filter(run => run.length >= 2);
        if (!runs.length) continue;
        jobs.push({path: item, flags, runs});
    }
    return jobs;
};

// Style properties that paper.js stores on Item._style and may be inherited from an ancestor
// (a path inside a Group/CompoundPath often has no values of its own while the group carries
// the fill, stroke and width).
const STYLE_PROPERTIES = [
    'fillColor', 'strokeColor', 'strokeWidth', 'strokeCap', 'strokeJoin',
    'strokeScaling', 'miterLimit', 'dashOffset', 'dashArray'
];

const styleGetterFor = key => `get${key.charAt(0).toUpperCase()}${key.slice(1)}`;

/**
 * Read a style property from the nearest ancestor that defines it explicitly.
 * @param {paper.Item} item Source item.
 * @param {string} key Style property name.
 * @return {*} Effective value.
 */
const resolveStyleProperty = (item, key) => {
    // paper.js draws every child of a CompoundPath with the CompoundPath's own style
    // (Item.getStyle returns the parent compound's style), so the child's own style values
    // must be ignored, not just used as a fallback.
    let current = item && item.parent instanceof paper.CompoundPath ? item.parent : item;
    while (current) {
        const style = current._style;
        if (style && style._values && Object.prototype.hasOwnProperty.call(style._values, key)) {
            return style[styleGetterFor(key)](true);
        }
        current = current.parent;
    }
    return item[key];
};

/**
 * Effective opacity including all ancestor groups.
 * @param {paper.Item} item Source item.
 * @return {number} Combined opacity.
 */
const resolveOpacity = item => {
    let opacity = 1;
    let current = item;
    while (current) {
        if (typeof current._opacity === 'number') opacity *= current._opacity;
        current = current.parent;
    }
    return opacity;
};

/**
 * Effective blend mode: the closest non-normal mode in the ancestor chain.
 * @param {paper.Item} item Source item.
 * @return {string} Blend mode.
 */
const resolveBlendMode = item => {
    let current = item;
    while (current) {
        if (current._blendMode && current._blendMode !== 'normal') return current._blendMode;
        current = current.parent;
    }
    return 'normal';
};

/**
 * Whether the item is visible considering its ancestors.
 * @param {paper.Item} item Source item.
 * @return {boolean} Effective visibility.
 */
const resolveVisible = item => {
    let current = item;
    while (current) {
        if (current._visible === false) return false;
        current = current.parent;
    }
    return true;
};

/**
 * Whether the item is locked considering its ancestors.
 * @param {paper.Item} item Source item.
 * @return {boolean} Effective lock state.
 */
const resolveLocked = item => {
    let current = item;
    while (current) {
        if (current._locked) return true;
        current = current.parent;
    }
    return false;
};

/**
 * Copy the effective style of the source path onto a standalone path.
 * @param {paper.Path} source Source path.
 * @param {paper.Path} target Target path.
 */
const copyStyle = (source, target) => {
    target.fillColor = cloneStyleValue(resolveStyleProperty(source, 'fillColor'));
    target.strokeColor = cloneStyleValue(resolveStyleProperty(source, 'strokeColor'));
    for (const key of STYLE_PROPERTIES) {
        if (key === 'fillColor' || key === 'strokeColor' || key === 'dashArray') continue;
        target[key] = resolveStyleProperty(source, key);
    }
    const dashArray = resolveStyleProperty(source, 'dashArray');
    target.dashArray = Array.isArray(dashArray) ? dashArray.slice() : [];
    target.opacity = resolveOpacity(source);
    target.blendMode = resolveBlendMode(source);
    target.visible = resolveVisible(source);
    target.locked = resolveLocked(source);
    target.guide = false;
    target.clipMask = false;
    target.data = {};
};

/**
 * Build a new path from a run of segments of the source path, keeping the curves between them.
 * @param {paper.Path} source Source path.
 * @param {!Array<number>} run Segment indices in path order.
 * @param {boolean} isWholeClosed True when the run is the entire closed path.
 * @param {paper.Matrix} matrix Matrix from source local space to the layer.
 * @return {paper.Path} New standalone path.
 */
const buildDetachedPath = (source, run, isWholeClosed, matrix) => {
    const segments = run.map((segmentIndex, index) => {
        const original = source.segments[segmentIndex];
        const isFirst = index === 0 && !isWholeClosed;
        const isLast = index === run.length - 1 && !isWholeClosed;
        return new paper.Segment({
            point: original.point.clone(),
            handleIn: isFirst ? new paper.Point(0, 0) : original.handleIn.clone(),
            handleOut: isLast ? new paper.Point(0, 0) : original.handleOut.clone()
        });
    });
    const path = new paper.Path({segments, closed: isWholeClosed, insert: false});
    copyStyle(source, path);
    if (!matrix.isIdentity()) {
        path.transform(matrix);
    }
    return path;
};

/**
 * Whether the current reshape selection contains a path portion that can be detached.
 * @return {boolean} True if there is something to detach.
 */
const hasDetachableSelection = () => getDetachJobs().length > 0;

/**
 * Move the selected portion of each selected path out of its current graphic into new
 * standalone path items at the top of the layer. The source path keeps its remaining
 * segments; a path that is fully selected is replaced by the standalone copy.
 * @return {boolean} True if any path was detached.
 */
const detachSelection = () => {
    const jobs = getDetachJobs();
    if (!jobs.length) return false;

    const created = [];
    const offsets = new Map();
    for (const job of jobs) {
        const source = job.path;
        const layer = source.layer;
        if (!layer) continue;
        let root = source;
        while (root.parent && root.parent !== layer) {
            root = root.parent;
        }
        const matrix = source.getGlobalMatrix(true).clone();
        const isWholeClosed = Boolean(source.closed) && job.runs.length === 1 &&
            job.runs[0].length === source.segments.length;
        const newPaths = [];
        for (const run of job.runs) {
            const closedRun = isWholeClosed && run.length === source.segments.length;
            const path = buildDetachedPath(source, run, closedRun, matrix);
            newPaths.push(path);
        }
        for (const path of newPaths) {
            const offset = offsets.get(root) || 0;
            const index = Math.min(root.index + 1 + offset, layer.children.length);
            layer.insertChild(index, path);
            offsets.set(root, offset + 1);
            created.push(path);
        }
        const selectedSegments = [];
        for (let i = 0; i < job.flags.length; i++) {
            if (job.flags[i]) selectedSegments.push(source.segments[i]);
        }
        for (const segment of selectedSegments) {
            if (source.segments.indexOf(segment) !== -1) segment.remove();
        }
        if (source.parent && source.segments.length < 2) {
            source.remove();
        }
    }
    if (!created.length) return false;
    paper.project.deselectAll();
    for (const path of created) {
        path.selected = true;
    }
    return true;
};

export {
    detachSelection,
    hasDetachableSelection
};
