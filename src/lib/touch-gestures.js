import bindAll from 'lodash.bindall';
import paper from '@turbowarp/paper';

import {pan, zoomOnFixedPoint} from '../helper/view';

/**
 * Two-finger pan and pinch-zoom for the paint editor's canvas.
 *
 * paper.js maps a single touch onto mouse events (touchstart becomes mousedown, and so on), which
 * is what makes drawing work with one finger, but it has no notion of a second finger: its
 * pointer layer keeps a `dragging` flag that is only cleared by the end of the whole touch
 * sequence, so a pinch would keep drawing with whichever finger landed first. This class takes
 * over as soon as a second finger lands, finishes the stroke that was in progress, and drives the
 * view itself.
 *
 * The listeners go on the canvas's parent in the capture phase. Listeners on the canvas itself
 * would not do: paper.js registers its own touch handlers on the canvas during setup, and
 * listeners on the same element run in registration order whatever the capture flag says, so ours
 * would always run after the stroke had already started. From the parent in the capture phase we
 * run before the event reaches the canvas at all, and stopping it there also keeps it from
 * reaching paper.js's document-level touchmove handler.
 */

// Number of fingers a pinch needs. A single touch is always left to paper.js so that drawing keeps
// working as it does with a mouse.
const PINCH_TOUCHES = 2;

// Used when the fingers are on top of each other, so that the zoom ratio stays finite.
const MIN_PINCH_DISTANCE = 1;

const getDistance = (a, b) => Math.sqrt(Math.pow(a.x - b.x, 2) + Math.pow(a.y - b.y, 2));

const getMidpoint = (a, b) => ({
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2
});

class CanvasTouchGestures {
    /**
     * @param {Element} canvas The paper.js canvas element
     * @param {function} onViewChange Called after the view has moved, so that the rest of the
     *     editor can catch up. Receives true when the zoom changed, since only then do the
     *     selection handles need redrawing.
     */
    constructor (canvas, onViewChange) {
        this.canvas = canvas;
        this.onViewChange = onViewChange;

        // Touches that started on the canvas, keyed by identifier and kept in the order they
        // arrived. Touches that start elsewhere -- a finger resting on the tool bar, say -- are
        // never added: they must not turn a stroke into a pinch, and must not be zoomed around.
        this.touches = new Map();
        this.pinching = false;
        this.prevDistance = 0;
        this.prevMidpoint = null;
        this.frame = null;

        bindAll(this, [
            'handleTouchStart',
            'handleTouchMove',
            'handleTouchEnd',
            'handleGestureEvent',
            'updateView'
        ]);
    }
    attach () {
        // The canvas's parent is the scrollable wrapper. Everything the editor draws on lives on
        // the canvas itself, so this covers the whole drawing surface and nothing else.
        this.host = this.canvas.parentElement || this.canvas;
        const options = {capture: true, passive: false};
        this.host.addEventListener('touchstart', this.handleTouchStart, options);
        this.host.addEventListener('touchmove', this.handleTouchMove, options);
        this.host.addEventListener('touchend', this.handleTouchEnd, options);
        this.host.addEventListener('touchcancel', this.handleTouchEnd, options);
        // iOS Safari fires these for page-level pinch-zoom even where touch-action is respected.
        this.host.addEventListener('gesturestart', this.handleGestureEvent, options);
        this.host.addEventListener('gesturechange', this.handleGestureEvent, options);
    }
    detach () {
        if (!this.host) return;
        this.cancelFrame();
        // Only the capture flag takes part in matching, so the options object matches the one the
        // listeners were added with.
        const options = {capture: true};
        this.host.removeEventListener('touchstart', this.handleTouchStart, options);
        this.host.removeEventListener('touchmove', this.handleTouchMove, options);
        this.host.removeEventListener('touchend', this.handleTouchEnd, options);
        this.host.removeEventListener('touchcancel', this.handleTouchEnd, options);
        this.host.removeEventListener('gesturestart', this.handleGestureEvent, options);
        this.host.removeEventListener('gesturechange', this.handleGestureEvent, options);
        this.host = null;
        this.touches.clear();
        this.pinching = false;
        this.prevDistance = 0;
        this.prevMidpoint = null;
    }
    handleGestureEvent (event) {
        event.preventDefault();
    }
    handleTouchStart (event) {
        if (event.target !== this.canvas) return;
        this.rememberTouches(event);
        if (this.pinching) {
            // A third finger. The first two keep driving the view; this one just has to be kept
            // from reaching paper.js.
            event.preventDefault();
            event.stopPropagation();
            return;
        }
        if (this.touches.size < PINCH_TOUCHES) return; // One finger draws, like a mouse does
        this.beginPinch(event);
        event.preventDefault();
        event.stopPropagation();
    }
    handleTouchMove (event) {
        this.updateTouches(event);
        if (!this.pinching) return; // One finger: paper.js drags the tool
        event.preventDefault();
        event.stopPropagation();
        // Touchmove fires faster than the display refreshes, and every applied move clamps the
        // view against the workspace and walks every item to do it. One update per frame is both
        // smoother and much cheaper; the pending frame reads the newest finger positions anyway.
        if (this.frame) return;
        this.frame = window.requestAnimationFrame(this.updateView);
    }
    handleTouchEnd (event) {
        for (const touch of event.changedTouches) {
            this.touches.delete(touch.identifier);
        }
        if (!this.pinching) return;
        if (this.touches.size > 0) {
            // Fingers are still down: stay in charge so the leftovers cannot draw, but rebase the
            // gesture on whatever remains so the view does not jump when it next moves.
            event.preventDefault();
            event.stopPropagation();
            this.resetBaseline();
            return;
        }
        // The last finger is up. This event has to reach paper.js -- it is what clears the
        // internal drag flag -- or no later stroke would ever start.
        this.pinching = false;
        this.prevDistance = 0;
        this.prevMidpoint = null;
        this.cancelFrame();
    }
    rememberTouches (event) {
        for (const touch of event.changedTouches) {
            this.touches.set(touch.identifier, {x: touch.clientX, y: touch.clientY});
        }
    }
    updateTouches (event) {
        for (const touch of event.touches) {
            if (this.touches.has(touch.identifier)) {
                this.touches.set(touch.identifier, {x: touch.clientX, y: touch.clientY});
            }
        }
    }
    /**
     * @return {?Array} The two touches that drive the gesture, or null if there are not two yet
     */
    getPinchPoints () {
        const points = [];
        for (const point of this.touches.values()) {
            points.push(point);
            if (points.length === PINCH_TOUCHES) return points;
        }
        return null;
    }
    resetBaseline () {
        const points = this.getPinchPoints();
        this.prevMidpoint = points ? getMidpoint(points[0], points[1]) : null;
        this.prevDistance = points ?
            Math.max(getDistance(points[0], points[1]), MIN_PINCH_DISTANCE) : 0;
    }
    beginPinch (event) {
        this.pinching = true;
        this.resetBaseline();
        this.endStroke(event);
    }
    /**
     * Hands the tool the mouseup it would have received had the finger been lifted, so that the
     * stroke in progress is finished where it is instead of being dragged along by the first
     * finger for the rest of the pinch.
     *
     * paper.js delivers a mouseup of its own when the last finger lifts, so tools do get a second
     * one. That is intentional: blocking it is the only way to keep the state that flag clears out
     * of sync. Every tool returns early once its stroke has been finished, so the repeat is a
     * no-op.
     *
     * @param {TouchEvent} event The touch event to hand to the tool in place of a mouse event
     */
    endStroke (event) {
        const tool = paper.tool;
        const view = paper.view;
        if (!tool || !view || typeof view._handleMouseEvent !== 'function') return;

        // The tool remembers the last point it was given, which is where the stroke currently
        // ends. Falling back to the view centre keeps a stale point from a previous stroke from
        // ever being used, since that would draw a line to it.
        const point = tool._point && tool._point.clone ? tool._point.clone() : view.center;
        view._handleMouseEvent('mouseup', event, point);
    }
    updateView () {
        this.frame = null;
        const points = this.getPinchPoints();
        const view = paper.view;
        if (!points || !view || !this.prevMidpoint) return;

        const distance = Math.max(getDistance(points[0], points[1]), MIN_PINCH_DISTANCE);
        const midpoint = getMidpoint(points[0], points[1]);

        // Pan first. Both pan and zoomOnFixedPoint clamp the view against the workspace, so
        // zooming first lets that clamp pull the canvas back before the pan is applied, which
        // shows up as the canvas fighting the fingers at the edges.
        //
        // pan() goes through view.scrollBy(), which is translate(-offset): a positive offset
        // moves the artwork left, so the finger delta has to be negated for the artwork to follow
        // the fingers. Dividing by zoom turns CSS pixels into project units.
        pan(
            (this.prevMidpoint.x - midpoint.x) / view.zoom,
            (this.prevMidpoint.y - midpoint.y) / view.zoom
        );

        // Zoom around the point under the midpoint of the fingers, which is where the pinch
        // "grabs" the artwork. Measured against the canvas, not the page, because that is the
        // space paper.js projects from. Read every frame rather than once per gesture: the canvas
        // changes size with the window, and on mobile when the browser chrome slides away.
        const rect = this.canvas.getBoundingClientRect();
        const pinchPoint = view.viewToProject(new paper.Point(
            midpoint.x - rect.left,
            midpoint.y - rect.top
        ));
        const zoomRatio = distance / this.prevDistance;
        const zoomBefore = view.zoom;
        zoomOnFixedPoint(zoomRatio, pinchPoint);

        this.prevDistance = distance;
        this.prevMidpoint = midpoint;
        this.onViewChange(view.zoom !== zoomBefore);
    }
    cancelFrame () {
        if (this.frame) {
            window.cancelAnimationFrame(this.frame);
            this.frame = null;
        }
    }
}

export default CanvasTouchGestures;
