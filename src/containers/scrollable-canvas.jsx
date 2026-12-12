import paper from '@turbowarp/paper';
import PropTypes from 'prop-types';

import React from 'react';
import {connect} from 'react-redux';
import ScrollableCanvasComponent from '../components/scrollable-canvas/scrollable-canvas.jsx';

import {clampViewBounds, pan, zoomOnFixedPoint, getWorkspaceBounds, ZOOM_FACTOR} from '../helper/view';
import {updateViewBounds} from '../reducers/view-bounds';
import {redrawSelectionBox} from '../reducers/selected-items';

import CanvasTouchGestures from '../lib/touch-gestures';
import {getEventXY} from '../lib/touch-utils';
import bindAll from 'lodash.bindall';

// Wheel delta that counts as one zoom step of `ZOOM_FACTOR`. A mouse notch reports deltaY = 100,
// so one notch is `ZOOM_FACTOR ** (100 / 250)`, about 1.18x (a ~18% step) — fine enough that the
// wheel stays a trim next to the buttons, and independent of the zoom level it is used at.
const WHEEL_ZOOM_DELTA_PER_STEP = 250;

// Length in CSS pixels of the track a scrollbar thumb slides along. The thumb is positioned as a
// percentage of the wrapper, so the wrapper *is* the track — but the mousedown lands on the hitbox
// that those percentages size, hence the hop to its parent. Measured rather than assumed because
// the track grows and shrinks with the editor, and because the cursor-to-workspace conversion
// depends on it (see the scrollbar move handlers).
const getScrollbarTrackLength = (event, isHorizontal) => {
    const track = event.currentTarget.parentElement;
    if (!track) {
        return 0;
    }
    const rect = track.getBoundingClientRect();
    return isHorizontal ? rect.width : rect.height;
};

class ScrollableCanvas extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, [
            'handleMouseDown',
            'handleDragMove',
            'handleDragEnd',
            'handleHorizontalScrollbarMouseDown',
            'handleHorizontalScrollbarMouseMove',
            'handleHorizontalScrollbarMouseUp',
            'handleVerticalScrollbarMouseDown',
            'handleVerticalScrollbarMouseMove',
            'handleVerticalScrollbarMouseUp',
            'handleWheel',
            'handleGestureViewChange',
            'attachCanvas',
            'detachCanvas'
        ]);
    }
    componentDidMount () {
        this.attachCanvas(this.props.canvas);
    }
    componentWillReceiveProps (nextProps) {
        // Only when the canvas itself is replaced. Re-attaching on every prop change would reset a
        // pinch in progress, and every pinch frame updates the view bounds and so re-renders us.
        if (nextProps.canvas !== this.props.canvas) {
            this.detachCanvas(this.props.canvas);
            this.attachCanvas(nextProps.canvas);
        }
    }
    componentWillUnmount () {
        this.detachCanvas(this.props.canvas);
    }
    attachCanvas (canvas) {
        if (!canvas) return;
        canvas.addEventListener('wheel', this.handleWheel);
        canvas.addEventListener('mousedown', this.handleMouseDown);
        this.touchGestures = new CanvasTouchGestures(canvas, this.handleGestureViewChange);
        this.touchGestures.attach();
    }
    detachCanvas (canvas) {
        if (canvas) {
            canvas.removeEventListener('wheel', this.handleWheel);
            canvas.removeEventListener('mousedown', this.handleMouseDown);
        }
        if (this.touchGestures) {
            this.touchGestures.detach();
            this.touchGestures = null;
        }
    }
    handleGestureViewChange (isZoomed) {
        this.props.updateViewBounds(paper.view.matrix);
        if (isZoomed) {
            // Selection handles are sized against the zoom, so they need resizing after a pinch
            this.props.redrawSelectionBox();
        }
    }
    handleMouseDown (event) {
        if (event.button === 1) {
            event.preventDefault();
            const {x, y} = getEventXY(event);
            this.initialMouseX = x;
            this.initialMouseY = y;
            this.initialScreenX = paper.view.matrix.tx;
            this.initialScreenY = paper.view.matrix.ty;
            this.initialCursor = this.props.canvas.style.cursor;
            this.props.canvas.style.cursor = 'move';
            window.addEventListener('mousemove', this.handleDragMove);
            window.addEventListener('mouseup', this.handleDragEnd);
        }
    }
    handleDragMove (event) {
        event.preventDefault();
        const {x, y} = getEventXY(event);
        paper.view.matrix.ty = this.initialScreenY - (this.initialMouseY - y);
        paper.view.matrix.tx = this.initialScreenX - (this.initialMouseX - x);
        clampViewBounds();
        this.props.updateViewBounds(paper.view.matrix);
        if (this.props.canvas) {
            this.props.canvas.style.cursor = 'move';
        }
    }
    handleDragEnd (event) {
        event.preventDefault();
        window.removeEventListener('mousemove', this.handleDragMove);
        window.removeEventListener('mouseup', this.handleDragEnd);
        if (this.props.canvas) {
            this.props.canvas.style.cursor = this.initialCursor;
        }
    }
    handleHorizontalScrollbarMouseDown (event) {
        this.initialMouseX = getEventXY(event).x;
        this.initialScreenX = paper.view.matrix.tx;
        this.scrollbarTrackLength = getScrollbarTrackLength(event, true);
        window.addEventListener('mousemove', this.handleHorizontalScrollbarMouseMove);
        window.addEventListener('touchmove', this.handleHorizontalScrollbarMouseMove, {passive: false});
        window.addEventListener('mouseup', this.handleHorizontalScrollbarMouseUp);
        window.addEventListener('touchend', this.handleHorizontalScrollbarMouseUp);
        event.preventDefault();
    }
    handleHorizontalScrollbarMouseMove (event) {
        const dx = this.initialMouseX - getEventXY(event).x;
        const ratio = this.scrollbarDragRatio(this.scrollbarTrackLength, getWorkspaceBounds().width);
        paper.view.matrix.tx = this.initialScreenX + (dx * ratio);
        clampViewBounds();
        this.props.updateViewBounds(paper.view.matrix);
        event.preventDefault();
    }
    // Converts cursor pixels into the canvas pixels the view matrix translates in, so the thumb
    // stays under the cursor. The track spans the whole workspace, so one cursor pixel is
    // `workspace length / track length` workspace units; those become canvas pixels after
    // multiplying by the zoom (one project unit is `zoom` canvas pixels). The old code used a
    // hard-coded 2 here, which is only right for a 480px-wide editor (workspace 960 / track 464)
    // and drifts off — by up to ~40% at high zoom — at any other width.
    scrollbarDragRatio (trackLength, workspaceLength) {
        return trackLength > 0 ? (paper.view.zoom * workspaceLength) / trackLength : 0;
    }
    handleHorizontalScrollbarMouseUp (event) {
        window.removeEventListener('mousemove', this.handleHorizontalScrollbarMouseMove);
        window.removeEventListener('touchmove', this.handleHorizontalScrollbarMouseMove, {passive: false});
        window.removeEventListener('mouseup', this.handleHorizontalScrollbarMouseUp);
        window.removeEventListener('touchend', this.handleHorizontalScrollbarMouseUp);
        this.initialMouseX = null;
        this.initialScreenX = null;
        this.scrollbarTrackLength = null;
        event.preventDefault();
    }
    handleVerticalScrollbarMouseDown (event) {
        this.initialMouseY = getEventXY(event).y;
        this.initialScreenY = paper.view.matrix.ty;
        this.scrollbarTrackLength = getScrollbarTrackLength(event, false);
        window.addEventListener('mousemove', this.handleVerticalScrollbarMouseMove);
        window.addEventListener('touchmove', this.handleVerticalScrollbarMouseMove, {passive: false});
        window.addEventListener('mouseup', this.handleVerticalScrollbarMouseUp);
        window.addEventListener('touchend', this.handleVerticalScrollbarMouseUp);
        event.preventDefault();
    }
    handleVerticalScrollbarMouseMove (event) {
        const dy = this.initialMouseY - getEventXY(event).y;
        const ratio = this.scrollbarDragRatio(this.scrollbarTrackLength, getWorkspaceBounds().height);
        paper.view.matrix.ty = this.initialScreenY + (dy * ratio);
        clampViewBounds();
        this.props.updateViewBounds(paper.view.matrix);
        event.preventDefault();
    }
    handleVerticalScrollbarMouseUp (event) {
        window.removeEventListener('mousemove', this.handleVerticalScrollbarMouseMove);
        window.removeEventListener('touchmove', this.handleVerticalScrollbarMouseMove, {passive: false});
        window.removeEventListener('mouseup', this.handleVerticalScrollbarMouseUp);
        window.removeEventListener('touchend', this.handleVerticalScrollbarMouseUp);
        this.initialMouseY = null;
        this.initialScreenY = null;
        this.scrollbarTrackLength = null;
        event.preventDefault();
    }
    handleWheel (event) {
        // Multiplier variable, so that non-pixel-deltaModes are supported. Needed for Firefox.
        // See #529 (or LLK/scratch-blocks#1190).
        const multiplier = event.deltaMode === 0x1 ? 15 : 1;
        const deltaX = event.deltaX * multiplier;
        const deltaY = event.deltaY * multiplier;
        const canvasRect = this.props.canvas.getBoundingClientRect();
        const offsetX = event.clientX - canvasRect.left;
        const offsetY = event.clientY - canvasRect.top;
        const fixedPoint = paper.view.viewToProject(
            new paper.Point(offsetX, offsetY)
        );
        if (event.metaKey || event.ctrlKey) {
            // Zoom keeping mouse location fixed. The delta is turned into a ratio rather than an
            // amount so that one notch magnifies the same fraction of the current zoom wherever
            // you are: added to the zoom it would be a huge jump when zoomed out and a no-op when
            // zoomed in.
            zoomOnFixedPoint(Math.pow(ZOOM_FACTOR, -deltaY / WHEEL_ZOOM_DELTA_PER_STEP), fixedPoint);
            this.props.updateViewBounds(paper.view.matrix);
            this.props.redrawSelectionBox(); // Selection handles need to be resized after zoom
        } else if (event.shiftKey && event.deltaX === 0) {
            // Scroll horizontally (based on vertical scroll delta)
            // This is needed as for some browser/system combinations which do not set deltaX.
            // See #156.
            const dx = deltaY / paper.view.zoom;
            pan(dx, 0);
            this.props.updateViewBounds(paper.view.matrix);
        } else {
            const dx = deltaX / paper.view.zoom;
            const dy = deltaY / paper.view.zoom;
            pan(dx, dy);
            this.props.updateViewBounds(paper.view.matrix);
            if (paper.tool) {
                paper.tool.view._handleMouseEvent('mousemove', event, fixedPoint);
            }
        }
        event.preventDefault();
    }
    render () {
        let widthPercent = 0;
        let heightPercent = 0;
        let topPercent = 0;
        let leftPercent = 0;
        if (paper.project) {
            const bounds = getWorkspaceBounds();
            const {x, y, width, height} = paper.view.bounds;
            widthPercent = Math.min(100, 100 * width / bounds.width);
            heightPercent = Math.min(100, 100 * height / bounds.height);
            const centerX = (x + (width / 2) - bounds.x) / bounds.width;
            const centerY = (y + (height / 2) - bounds.y) / bounds.height;
            topPercent = Math.max(0, (100 * centerY) - (heightPercent / 2));
            leftPercent = Math.max(0, (100 * centerX) - (widthPercent / 2));
        }
        return (
            <ScrollableCanvasComponent
                hideScrollbars={this.props.hideScrollbars}
                horizontalScrollLengthPercent={widthPercent}
                horizontalScrollStartPercent={leftPercent}
                style={this.props.style}
                verticalScrollLengthPercent={heightPercent}
                verticalScrollStartPercent={topPercent}
                onHorizontalScrollbarMouseDown={this.handleHorizontalScrollbarMouseDown}
                onVerticalScrollbarMouseDown={this.handleVerticalScrollbarMouseDown}
            >
                {this.props.children}
            </ScrollableCanvasComponent>
        );
    }
}

ScrollableCanvas.propTypes = {
    canvas: PropTypes.instanceOf(Element),
    children: PropTypes.node.isRequired,
    hideScrollbars: PropTypes.bool,
    redrawSelectionBox: PropTypes.func.isRequired,
    style: PropTypes.string,
    updateViewBounds: PropTypes.func.isRequired
};

const mapStateToProps = state => ({
    viewBounds: state.scratchPaint.viewBounds
});
const mapDispatchToProps = dispatch => ({
    redrawSelectionBox: () => {
        dispatch(redrawSelectionBox());
    },
    updateViewBounds: matrix => {
        dispatch(updateViewBounds(matrix));
    }
});


export default connect(
    mapStateToProps,
    mapDispatchToProps
)(ScrollableCanvas);
