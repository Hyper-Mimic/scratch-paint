import paper from '@turbowarp/paper';
import Modes from '../../lib/modes';
import {styleShape} from '../style-path';
import {clearSelection, getSelectedRootItems} from '../selection';
import {getSquareDimensions} from '../math';
import BoundingBoxTool from '../selection-tools/bounding-box-tool';
import NudgeTool from '../selection-tools/nudge-tool';

/**
 * Ratio between a cubic curve handle and the radius of the quarter circle it approximates.
 * This is the same constant paper.js uses internally to build rounded Path.Rectangles.
 */
const ARC_HANDLE_RATIO = 0.5522847498307936;

/**
 * How far the two ends of a corner arc may disagree about where their corner is before the shape
 * counts as no longer being a rounded rectangle this tool can rebuild.
 */
const CORNER_TOLERANCE = 0.01;

/**
 * Clamp a radius to the largest one a rectangle can hold. Keeping every radius at half of the
 * shorter side or below means that neighbouring corners can never cross each other, since
 * (topLeft + topRight) <= width and (topLeft + bottomLeft) <= height.
 * @param {number} radius Requested radius
 * @param {number} maxRadius Largest radius that still fits
 * @return {number} Radius that is actually drawable
 */
const clampRadiusTo = (radius, maxRadius) => {
    const value = Number(radius);
    return Number.isFinite(value) ? Math.max(0, Math.min(value, maxRadius)) : 0;
};

/**
 * The four corners of a rectangle, in the order the path visits them: top-left, top-right,
 * bottom-right, bottom-left. That runs along the top edge, down the right side, back along the
 * bottom edge and up the left side, i.e. clockwise.
 * @param {paper.Rectangle} rect Rectangle to describe, with positive width and height
 * @return {Array<paper.Point>} Corners in drawing order
 */
const rectToCorners = rect => [
    new paper.Point(rect.x, rect.y),
    new paper.Point(rect.x + rect.width, rect.y),
    new paper.Point(rect.x + rect.width, rect.y + rect.height),
    new paper.Point(rect.x, rect.y + rect.height)
];

/**
 * Largest radius that still fits between the corners of a quad, i.e. half of its shorter side.
 * @param {Array<paper.Point>} corners Corners in drawing order
 * @return {number} Largest usable radius
 */
const getMaxRadius = corners => Math.min(
    corners[1].subtract(corners[0]).length,
    corners[3].subtract(corners[0]).length
) / 2;

/**
 * Build the segments of a rounded rectangle from its four corner points.
 *
 * Every corner contributes the two points where its arc leaves and rejoins the two edges it sits
 * between; a corner with no radius contributes a single sharp point instead. The arcs are real
 * circular arcs, cubics using the standard kappa handle ratio, so the outline matches the rounded
 * rectangles paper.js builds itself and the radius means what it says.
 *
 * Working from corner points rather than an axis-aligned rectangle is what lets this routine also
 * rebuild a shape that has since been moved, scaled or rotated: the corners are read back out of
 * the path's own segments, so the new outline always lands in the frame the old one was drawn in.
 *
 * @param {Array<paper.Point>} corners Corners in drawing order, starting at the top-left
 * @param {Array<number>} cornerRadii Radii as [topLeft, topRight, bottomRight, bottomLeft]
 * @return {Array<paper.Segment>} Segments in drawing order, starting on the top edge
 */
const createRoundedRectangleSegments = (corners, cornerRadii) => {
    const count = corners.length;
    const groups = corners.map((corner, index) => {
        const radius = cornerRadii[index];
        if (!(radius > 0)) return [new paper.Segment(corner)];

        // Unit vectors along the two edges meeting at this corner, pointing away from it.
        const inDirection = corner.subtract(corners[(index + count - 1) % count]).normalize();
        const outDirection = corners[(index + 1) % count].subtract(corner).normalize();
        const handle = radius * ARC_HANDLE_RATIO;
        const arriving = corner.subtract(inDirection.multiply(radius));
        const leaving = corner.add(outDirection.multiply(radius));

        // The path walks into a corner before it leaves it, so the point on the incoming edge
        // comes first. Handles point along the tangent of the arc at each end.
        return [
            new paper.Segment(arriving, null, inDirection.multiply(handle)),
            new paper.Segment(leaving, outDirection.multiply(-handle), null)
        ];
    });
    const segments = [].concat(...groups);
    // A rounded top-left corner puts its arrival point first; the path has always started on the
    // top edge just after that corner instead, so rotate the arrival point to the end. A square
    // top-left corner is already a single point, so there is nothing to move.
    if (cornerRadii[0] > 0) segments.push(segments.shift());
    return segments;
};

/**
 * Give a path the rounded-rectangle geometry for a set of corner radii. Position, size, rotation
 * and z index are all left alone; only the corners change.
 * @param {paper.Path} path Path this tool drew
 * @param {Array<paper.Point>} corners Corners to build on, in drawing order
 * @param {Array<number>} cornerRadii Radii as [topLeft, topRight, bottomRight, bottomLeft]
 * @return {Array<number>} Radii that were actually used, after clamping
 */
const applyRadiiToPath = (path, corners, cornerRadii) => {
    const maxRadius = getMaxRadius(corners);
    const radii = cornerRadii.map(radius => clampRadiusTo(radius, maxRadius));
    path.segments = createRoundedRectangleSegments(corners, radii);
    path.data.cornerRadii = radii;
    return radii;
};

/**
 * Read the corner frame of a rounded rectangle this tool drew back out of its segments.
 *
 * Each corner is recovered from its arc handles: at one end of a corner arc the handle is
 * `radius * kappa` long and points from the corner along one of its edges, so the corner sits one
 * handle length divided by kappa away from that arc end point. Reading the frame back out this way
 * is what lets a later radius change survive whatever the shape has been through in between —
 * moving, scaling and rotating all end up in the segment points and handles.
 *
 * @param {paper.Item} item Item to inspect
 * @return {?{corners: Array<paper.Point>, radii: Array<number>}} Corner frame in drawing order, or
 *     null if the item is not a rounded rectangle this tool can rebuild
 */
const readRoundedRectangle = item => {
    const stored = item && item.data && item.data.cornerRadii;
    if (!Array.isArray(stored) || stored.length !== 4) return null;
    const segments = item.segments;
    if (!segments) return null;
    // One segment for a square corner, two for a rounded one.
    const rounded = stored.filter(radius => radius > 0).length;
    if (segments.length !== 4 + rounded) return null;

    // Undo the rotation of the path's start point so the segments come out grouped by corner with
    // the arrival point first, exactly the way they were written.
    const ordered = stored[0] > 0 ? segments.slice(-1).concat(segments.slice(0, -1)) : segments;

    const corners = [];
    const radii = [];
    let index = 0;
    for (let i = 0; i < 4; i++) {
        if (stored[i] > 0) {
            const arrival = ordered[index++];
            const departure = ordered[index++];
            // Both handles point from their end of the arc towards the corner the arc cut off.
            const corner = arrival.point.add(arrival.handleOut.multiply(1 / ARC_HANDLE_RATIO));
            const fromDeparture = departure.point.add(departure.handleIn.multiply(1 / ARC_HANDLE_RATIO));
            // Both ends of the arc have to agree on where the corner is. If they do not, the shape
            // has been edited in a way this tool did not make, and rebuilding it would only
            // destroy what is there.
            if (corner.subtract(fromDeparture).length > CORNER_TOLERANCE) return null;
            corners.push(corner);
            radii.push(arrival.handleOut.length / ARC_HANDLE_RATIO);
        } else {
            corners.push(ordered[index++].point.clone());
            radii.push(0);
        }
    }
    return {corners, radii};
};

/**
 * Radii rounded the way the toolbar stores and displays them.
 * @param {Array<number>} radii Radii to round
 * @return {Array<number>} Radii to two decimals
 */
const roundRadii = radii => radii.map(radius => Math.round(radius * 100) / 100);

/**
 * Are these radii different enough from the ones already on a shape to be worth rebuilding it?
 * Compared at the precision radii are stored at, so simply reading a shape's own radii back out
 * and pushing them through the toolbar again does not count as an edit.
 * @param {Array<number>} current Radii the shape has now
 * @param {Array<number>} requested Radii being asked for
 * @param {number} maxRadius Largest radius the shape can hold
 * @return {boolean} True if the shape needs rebuilding
 */
const radiiDiffer = (current, requested, maxRadius) => current.some((radius, index) =>
    Math.abs(Math.round(radius * 100) - Math.round(clampRadiusTo(requested[index], maxRadius) * 100)) >= 1);

/**
 * Tool for drawing rounded rectangles.
 */
class RoundedRectTool extends paper.Tool {
    static get TOLERANCE () {
        return 2;
    }
    /**
     * Smallest width and height, in canvas units, that is kept as a shape when the mouse is
     * released. Anything smaller is treated as an accidental click.
     */
    static get MIN_SIZE () {
        return 1;
    }
    /**
     * @param {function} setSelectedItems Callback to set the set of selected items in the Redux state
     * @param {function} clearSelectedItems Callback to clear the set of selected items in the Redux state
     * @param {function} setCursor Callback to set the visible mouse cursor
     * @param {!function} onUpdateImage A callback to call when the image visibly changes
     */
    constructor (setSelectedItems, clearSelectedItems, setCursor, onUpdateImage) {
        super();
        this.setSelectedItems = setSelectedItems;
        this.clearSelectedItems = clearSelectedItems;
        this.onUpdateImage = onUpdateImage;
        this.boundingBoxTool = new BoundingBoxTool(
            Modes.ROUNDED_RECT,
            setSelectedItems,
            clearSelectedItems,
            setCursor,
            onUpdateImage
        );
        const nudgeTool = new NudgeTool(Modes.ROUNDED_RECT, this.boundingBoxTool, onUpdateImage);

        // We have to set these functions instead of just declaring them because
        // paper.js tools hook up the listeners in the setter functions.
        this.onMouseDown = this.handleMouseDown;
        this.onMouseDrag = this.handleMouseDrag;
        this.onMouseMove = this.handleMouseMove;
        this.onMouseUp = this.handleMouseUp;
        this.onKeyUp = nudgeTool.onKeyUp;
        this.onKeyDown = nudgeTool.onKeyDown;

        this.roundedRect = null;
        this.hasGeometry = false;
        this.colorState = null;
        this.cornerRadii = [20, 20, 20, 20];
        this.isBoundingBoxMode = null;
        this.active = false;
    }

    getHitOptions () {
        return {
            segments: true,
            stroke: true,
            curves: true,
            fill: true,
            guide: false,
            match: hitResult =>
                (hitResult.item.data && (hitResult.item.data.isScaleHandle || hitResult.item.data.isRotHandle)) ||
                hitResult.item.selected,
            tolerance: RoundedRectTool.TOLERANCE / paper.view.zoom
        };
    }

    /**
     * Should be called if the selection changes to update the bounds of the bounding box.
     * @param {Array<paper.Item>} selectedItems Array of selected items.
     */
    onSelectionChanged (selectedItems) {
        this.boundingBoxTool.onSelectionChanged(selectedItems);
    }

    setColorState (colorState) {
        this.colorState = colorState;
    }

    /**
     * Set the radii the next shape is drawn with, and re-round anything already selected: a
     * rounded rectangle keeps its corner radii editable long after it was drawn.
     * @param {Array<number>} cornerRadii Radii as [topLeft, topRight, bottomRight, bottomLeft]
     * @return {boolean} True if the geometry of a selected shape changed
     */
    setCornerRadii (cornerRadii) {
        if (!Array.isArray(cornerRadii) || cornerRadii.length !== 4) return false;
        this.cornerRadii = cornerRadii.map(radius => clampRadiusTo(radius, Infinity));
        return this.applyRadiiToSelection();
    }

    /**
     * Radii shared by everything selected, or null when there is nothing worth reporting: an empty
     * selection, a shape this tool did not draw, shapes whose radii differ, or a selection that
     * already matches the toolbar.
     *
     * That last case matters. A shape that was just drawn has the toolbar's radii clamped to its
     * own size — anything larger and neighbouring corners would cross each other — so reporting
     * the clamped values back would quietly pull the toolbar down to whatever fitted every time a
     * shape too small for the current radius is drawn. Picking an older shape up again still
     * reports, because then the toolbar is showing a radius that shape does not have.
     *
     * @return {?Array<number>} Radii as [topLeft, topRight, bottomRight, bottomLeft]
     */
    getSelectionRadii () {
        const items = getSelectedRootItems();
        if (items.length === 0) return null;

        const geometries = [];
        for (const item of items) {
            const geometry = readRoundedRectangle(item);
            if (!geometry) return null;
            geometries.push(geometry);
        }

        const radii = roundRadii(geometries[0].radii);
        const shared = geometries.every(geometry =>
            roundRadii(geometry.radii).every((radius, index) => radius === radii[index]));
        if (!shared) return null;

        const alreadyAtToolbarRadii = geometries.every(geometry =>
            !radiiDiffer(geometry.radii, this.cornerRadii, getMaxRadius(geometry.corners)));
        return alreadyAtToolbarRadii ? null : radii;
    }

    /**
     * Give every selected rounded rectangle the tool's current radii. Items this tool did not
     * draw, and shapes already at those radii, are left alone.
     * @return {boolean} True if any shape was rebuilt
     */
    applyRadiiToSelection () {
        let changed = false;
        for (const item of getSelectedRootItems()) {
            const geometry = readRoundedRectangle(item);
            if (!geometry) continue;
            if (!radiiDiffer(geometry.radii, this.cornerRadii, getMaxRadius(geometry.corners))) continue;
            applyRadiiToPath(item, geometry.corners, this.cornerRadii);
            changed = true;
        }
        if (changed) this.onUpdateImage();
        return changed;
    }

    /**
     * Work out the rectangle currently being dragged, applying the modifier keys.
     * Shift constrains it to a square, alt draws it outwards from the click point.
     * @param {object} event paper.js mouse event
     * @return {paper.Rectangle} Rectangle with positive width and height
     */
    getDraggedRect (event) {
        const rect = new paper.Rectangle(event.downPoint, event.point);

        if (event.modifiers.shift) {
            const square = getSquareDimensions(event.downPoint, event.point);
            rect.size = square.size.abs();
            rect.position = square.position;
        }

        if (event.modifiers.alt) {
            const size = rect.size.abs();
            rect.x = event.downPoint.x - (size.width / 2);
            rect.y = event.downPoint.y - (size.height / 2);
            rect.size = size;
        }

        // paper.js keeps the sign of the drag, but the rest of this tool assumes a top-left
        // anchored rectangle with positive dimensions.
        if (rect.width < 0) {
            rect.x += rect.width;
            rect.width = -rect.width;
        }
        if (rect.height < 0) {
            rect.y += rect.height;
            rect.height = -rect.height;
        }

        return rect;
    }

    /**
     * Update the preview in place. The path item is created once per drag and only its segments
     * are replaced, instead of removing and recreating the item on every mousemove.
     * @param {paper.Rectangle} rect Rectangle with positive width and height
     */
    updateGeometry (rect) {
        if (!this.roundedRect) {
            this.roundedRect = new paper.Path();
            this.roundedRect.closed = true;
        }
        applyRadiiToPath(this.roundedRect, rectToCorners(rect), this.cornerRadii);
        // Gradient fills are derived from the item's bounds, so styling has to be refreshed
        // while the shape grows.
        if (this.colorState) {
            styleShape(this.roundedRect, this.colorState);
        }
        this.hasGeometry = true;
    }

    /**
     * Throw away the in-progress preview, e.g. when the drag shrinks back down to nothing.
     */
    clearGeometry () {
        if (this.roundedRect) {
            this.roundedRect.remove();
            this.roundedRect = null;
        }
        this.hasGeometry = false;
    }

    handleMouseDown (event) {
        if (event.event.button > 0) return; // only first mouse button
        this.active = true;
        this.hasGeometry = false;

        if (this.boundingBoxTool.onMouseDown(
            event, false /* clone */, false /* multiselect */, false /* doubleClicked */, this.getHitOptions())) {
            this.isBoundingBoxMode = true;
        } else {
            this.isBoundingBoxMode = false;
            clearSelection(this.clearSelectedItems);
        }
    }

    handleMouseDrag (event) {
        if (event.event.button > 0 || !this.active) return; // only first mouse button

        if (this.isBoundingBoxMode) {
            this.boundingBoxTool.onMouseDrag(event);
            return;
        }

        const rect = this.getDraggedRect(event);
        if (Math.abs(rect.width) < RoundedRectTool.MIN_SIZE || Math.abs(rect.height) < RoundedRectTool.MIN_SIZE) {
            // Not a shape yet. Drop the preview so the canvas doesn't keep a stale outline.
            this.clearGeometry();
            return;
        }

        this.updateGeometry(rect);
    }

    handleMouseMove (event) {
        this.boundingBoxTool.onMouseMove(event, this.getHitOptions());
    }

    handleMouseUp (event) {
        if (event.event.button > 0 || !this.active) return; // only first mouse button

        if (this.isBoundingBoxMode) {
            this.boundingBoxTool.onMouseUp(event);
            this.isBoundingBoxMode = null;
            this.active = false;
            return;
        }

        const roundedRect = this.roundedRect;
        const hasGeometry = this.hasGeometry;
        this.roundedRect = null;
        this.hasGeometry = false;
        this.active = false;

        if (!roundedRect) return;

        if (hasGeometry) {
            roundedRect.selected = true;
            this.setSelectedItems();
            this.onUpdateImage();
        } else {
            // Click without a drag: don't leave an invisible zero-sized shape behind.
            roundedRect.remove();
        }
    }

    deactivateTool () {
        // Switching tools mid-drag must not leave the preview item on the canvas.
        this.clearGeometry();
        this.isBoundingBoxMode = null;
        this.active = false;
        this.boundingBoxTool.deactivateTool();
    }
}

export default RoundedRectTool;
