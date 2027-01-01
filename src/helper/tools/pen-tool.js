import paper from '@turbowarp/paper';
import {styleShape} from '../style-path';
import {clearSelection} from '../selection';
import {getGuideColor} from '../guides';
import {getGuideLayer} from '../layer';

const CLOSE_TOLERANCE = 8;
const DOUBLE_CLICK_MS = 320;
const ANCHOR_RADIUS = 3.5;
const CLOSE_TARGET_RADIUS = 4.5;
const HALO_RADIUS = 7;
const HANDLE_RADIUS = 2.75;
const ANCHOR_STROKE = 1.25;
const PREVIEW_STROKE = 1;
const WHITE = '#ffffff';

/**
 * Pen tool modelled after Gandi 3's pen: click to place corner anchors, press and drag to
 * pull out symmetric bezier handles, click the first anchor (or press Enter / Esc / double
 * click the last anchor) to finish. While drawing, an overlay on the guide layer shows the
 * anchors, the handles of the active anchor, a live preview of the next curve and a
 * highlighted target when the cursor is close enough to close the path.
 */
class PenTool extends paper.Tool {
    /**
     * @param {function} setSelectedItems Callback updating the Redux selection state
     * @param {function} clearSelectedItems Callback clearing the Redux selection state
     * @param {function} setCursor Callback to set the visible cursor
     * @param {function} onUpdateImage Callback to publish the changed artwork
     */
    constructor (setSelectedItems, clearSelectedItems, setCursor, onUpdateImage) {
        super();
        this.setSelectedItems = setSelectedItems;
        this.clearSelectedItems = clearSelectedItems;
        this.setCursor = setCursor;
        this.onUpdateImage = onUpdateImage;

        this.onMouseDown = this.handleMouseDown;
        this.onMouseDrag = this.handleMouseDrag;
        this.onMouseUp = this.handleMouseUp;
        this.onMouseMove = this.handleMouseMove;
        this.onKeyDown = this.handleKeyDown;

        this.path = null;
        this.colorState = null;
        this.dragging = false;
        this.lastDownTime = 0;
        this.lastDownPoint = null;
        this.cursorPoint = null;
        this.overlay = null;
        this.active = false;
    }
    setColorState (colorState) {
        this.colorState = colorState;
        if (this.path && this.colorState) {
            styleShape(this.path, this.colorState);
        }
    }
    isNear (point, target) {
        if (!point || !target) return false;
        return point.getDistance(target) <= (CLOSE_TOLERANCE / paper.view.zoom);
    }
    isCloseTarget () {
        if (!this.path || this.path.segments.length < 2 || !this.cursorPoint) return false;
        return this.isNear(this.cursorPoint, this.path.firstSegment.point);
    }
    handleMouseDown (event) {
        if (event.event && event.event.button > 0) return;
        const now = Date.now();
        this.cursorPoint = event.point.clone();
        if (this.path) {
            const first = this.path.firstSegment;
            const last = this.path.lastSegment;
            if (this.path.segments.length >= 2 && first && this.isNear(event.point, first.point)) {
                this.finish(true);
                return;
            }
            if (last && this.isNear(event.point, last.point) && (now - this.lastDownTime) < DOUBLE_CLICK_MS) {
                this.finish(false);
                return;
            }
            if (last && this.isNear(event.point, last.point)) {
                this.lastDownTime = now;
                this.dragging = true;
                this.drawOverlay();
                return;
            }
            this.path.add(new paper.Segment(event.point));
            this.dragging = true;
            this.lastDownTime = now;
            this.lastDownPoint = event.point.clone();
            this.drawOverlay();
            return;
        }
        clearSelection(this.clearSelectedItems);
        const path = new paper.Path();
        if (this.colorState) styleShape(path, this.colorState);
        path.add(new paper.Segment(event.point));
        this.path = path;
        this.dragging = true;
        this.lastDownTime = now;
        this.lastDownPoint = event.point.clone();
        this.drawOverlay();
    }
    handleMouseMove (event) {
        this.cursorPoint = event.point.clone();
        if (this.path) this.drawOverlay();
    }
    handleMouseDrag (event) {
        if (!this.path || !this.dragging) return;
        const last = this.path.lastSegment;
        if (!last) return;
        this.cursorPoint = event.point.clone();
        const delta = event.point.subtract(last.point);
        last.handleOut = delta;
        last.handleIn = delta.multiply(-1);
        this.drawOverlay();
    }
    handleMouseUp (event) {
        this.dragging = false;
        if (event && event.point) this.cursorPoint = event.point.clone();
        if (this.path) this.drawOverlay();
    }
    handleKeyDown (event) {
        if (!this.path) return;
        if (event.key === 'Enter' || event.key === 'Escape') {
            event.preventDefault();
            this.finish(false);
        } else if (event.key === 'Backspace' || event.key === 'Delete') {
            event.preventDefault();
            if (this.path.segments.length <= 1) {
                this.path.remove();
                this.path = null;
                this.cursorPoint = null;
                this.clearOverlay();
            } else {
                this.path.lastSegment.remove();
                this.drawOverlay();
            }
        }
    }
    clearOverlay () {
        if (this.overlay) {
            if (this.overlay.parent) this.overlay.remove();
            this.overlay = null;
        }
    }
    drawOverlay () {
        this.clearOverlay();
        if (!this.path || !this.path.segments.length || !paper.view) return;
        const scale = 1 / (paper.view.zoom || 1);
        const accent = getGuideColor();
        const items = [];

        const addCircle = (center, radius, fill, stroke, strokeWidth) => {
            const circle = new paper.Path.Circle({center, radius, insert: false});
            if (fill) circle.fillColor = fill;
            if (stroke) {
                circle.strokeColor = stroke;
                circle.strokeWidth = strokeWidth;
            }
            items.push(circle);
            return circle;
        };
        const addLine = (from, to, width, color, opacity) => {
            const line = new paper.Path.Line({from, to, insert: false});
            line.strokeColor = color;
            line.strokeWidth = width;
            line.strokeCap = 'round';
            if (typeof opacity === 'number') line.opacity = opacity;
            items.push(line);
            return line;
        };

        const segments = this.path.segments;
        const first = segments[0];
        const last = segments[segments.length - 1];
        const closeTarget = this.isCloseTarget();

        // Preview of the segment that the next click would add (or of the closing segment).
        if (!this.dragging && this.cursorPoint) {
            const to = closeTarget ? first.point : this.cursorPoint;
            const startHandle = last.handleOut ? last.handleOut.clone() : new paper.Point(0, 0);
            const endHandle = closeTarget && first.handleIn ?
                first.handleIn.clone() : new paper.Point(0, 0);
            const preview = new paper.Path({
                segments: [
                    new paper.Segment(last.point, new paper.Point(0, 0), startHandle),
                    new paper.Segment(to, endHandle, new paper.Point(0, 0))
                ],
                insert: false
            });
            preview.strokeColor = accent;
            preview.strokeWidth = PREVIEW_STROKE * scale;
            preview.fillColor = null;
            items.push(preview);
        }

        // Handles of the anchor being edited (and of the close target, if any).
        const focused = [last];
        if (closeTarget && first !== last) focused.push(first);
        for (const segment of focused) {
            for (const handle of [segment.handleIn, segment.handleOut]) {
                if (!handle || handle.length === 0) continue;
                const end = segment.point.add(handle);
                addLine(segment.point, end, PREVIEW_STROKE * scale, accent, 0.85);
                addCircle(end, HANDLE_RADIUS * scale, WHITE, accent, ANCHOR_STROKE * scale);
            }
        }

        // Anchors: white dots with an accent outline; the active tip and the close target are
        // filled in, and the close target also gets a halo so it reads as a drop target.
        for (let i = 0; i < segments.length; i++) {
            const segment = segments[i];
            const isTip = segment === last;
            const isTarget = closeTarget && segment === first;
            if (isTarget) {
                const halo = new paper.Path.Circle({
                    center: segment.point,
                    radius: HALO_RADIUS * scale,
                    insert: false
                });
                halo.fillColor = accent;
                halo.opacity = 0.2;
                items.push(halo);
            }
            const active = isTip || isTarget;
            const radius = (isTarget ? CLOSE_TARGET_RADIUS : ANCHOR_RADIUS) * scale;
            addCircle(
                segment.point,
                radius,
                active ? accent : WHITE,
                active ? WHITE : accent,
                ANCHOR_STROKE * scale
            );
        }

        if (!items.length) return;
        const group = new paper.Group(items);
        group.parent = getGuideLayer();
        group.data.isHelperItem = true;
        group.guide = true;
        group.locked = true;
        for (const item of items) {
            item.guide = true;
            item.locked = true;
        }
        this.overlay = group;
    }
    finish (closed) {
        const path = this.path;
        this.path = null;
        this.dragging = false;
        this.cursorPoint = null;
        this.clearOverlay();
        if (!path) return;
        if (path.segments.length < 2) {
            path.remove();
            return;
        }
        if (closed) path.closed = true;
        if (this.colorState) styleShape(path, this.colorState);
        paper.project.deselectAll();
        path.selected = true;
        this.setSelectedItems();
        this.onUpdateImage();
    }
    deactivateTool () {
        if (this.path) this.finish(false);
        this.clearOverlay();
    }
}

export default PenTool;
