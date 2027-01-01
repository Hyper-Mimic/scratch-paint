import paper from '@turbowarp/paper';

// Paper's SVG exporter compares every child's style with its parent's computed style before
// deciding whether an attribute can be inherited. For a Layer or Group, computing a style
// property walks all of its children, so exporting a layer/group with many children is O(n²)
// (an 1100-path layer takes ~800ms instead of ~25ms).
//
// Detaching each container's `_style._owner` for the duration of the export makes those style
// getters O(1): they fall back to the container's own values/defaults, so children emit their
// style attributes explicitly instead of relying on parent aggregation. The SVG is visually
// identical (just slightly more verbose), and the original owners are restored afterwards.
const isStyleContainer = item => Boolean(item) &&
    Boolean(item._style) &&
    (item instanceof paper.Group || item instanceof paper.Layer) &&
    !(item instanceof paper.CompoundPath);

const collectStyleContainers = roots => {
    const containers = [];
    const seen = new Set();
    const visit = item => {
        if (!item || seen.has(item)) return;
        seen.add(item);
        if (isStyleContainer(item)) containers.push(item);
        if (item.children && item.children.length) {
            for (const child of item.children) visit(child);
        }
    };
    for (const root of roots) visit(root);
    return containers;
};

/**
 * Run an SVG export with parent-style aggregation disabled for the given roots.
 * @param {Array<paper.Item>} roots Top-level items involved in the export.
 * @param {function} exportFn Callback that performs the actual export.
 * @return {*} Whatever exportFn returns.
 */
const withFastStyleExport = (roots, exportFn) => {
    const containers = collectStyleContainers(roots);
    const owners = containers.map(item => item._style._owner);
    for (const item of containers) {
        item._style._owner = null;
    }
    try {
        return exportFn();
    } finally {
        for (let i = 0; i < containers.length; i++) {
            containers[i]._style._owner = owners[i];
        }
    }
};

export default withFastStyleExport;
