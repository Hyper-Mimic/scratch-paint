import paper from '@turbowarp/paper';

/**
 * Top-level root item an item belongs to (the child of its Layer).
 * @param {paper.Item} item Any paper item.
 * @return {paper.Item} Root item.
 */
const getRootOfItem = item => {
    let current = item;
    while (current && current.parent && !(current.parent instanceof paper.Layer)) {
        current = current.parent;
    }
    return current;
};

/**
 * Whether an item or any of its ancestors is locked.
 * @param {paper.Item} item Any paper item.
 * @return {boolean} True when the item cannot be edited.
 */
const isItemLocked = item => {
    let current = item;
    while (current) {
        if (current.locked) return true;
        if (current instanceof paper.Layer) break;
        current = current.parent;
    }
    return false;
};

/**
 * Whether an item or any item nested inside it is locked. A group containing a locked
 * child counts as locked, because editing the group would also move or remove that child.
 * @param {paper.Item} item Any paper item.
 * @return {boolean} True when the item tree contains a locked item.
 */
const isTreeLocked = item => {
    if (!item) return false;
    if (isItemLocked(item)) return true;
    const children = item.children;
    if (!children || !children.length) return false;
    for (const child of children) {
        if (isTreeLocked(child)) return true;
    }
    return false;
};

/**
 * Whether an item can be selected and edited by the editor tools and panels.
 * @param {paper.Item} item Any paper item.
 * @return {boolean} True when neither the item nor its layer tree is locked.
 */
const isItemEditable = item => Boolean(item) && !isTreeLocked(getRootOfItem(item));

export {
    getRootOfItem,
    isItemEditable,
    isItemLocked,
    isTreeLocked
};
