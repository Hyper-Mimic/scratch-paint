import paper from '@turbowarp/paper';
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import {connect} from 'react-redux';
import bindAll from 'lodash.bindall';

import GandiPanelComponent from '../components/gandi-panel/gandi-panel.jsx';
import styles from '../components/gandi-panel/gandi-panel.css';

import {setSelectedItems as setSelectedItemsAction} from '../reducers/selected-items';

import {getSelectedLeafItems} from '../helper/selection';
import {
    bringForward,
    bringToFront,
    sendBackward,
    sendToBack,
    shouldShowBringForward,
    shouldShowSendBackward
} from '../helper/order';
import {
    alignSelection,
    applyBooleanOperation,
    applyTransformField,
    centerSelection,
    deleteSelectedRoots,
    getLayerList,
    getSelectionInfo,
    renameLayerItem,
    selectRootItemById,
    toggleAspectRatioLock,
    toggleItemLocked,
    toggleItemVisible
} from '../helper/gandi/gandi-actions';
import {exportArtwork} from '../helper/gandi/gandi-export';
import {generateItemThumbnail, getItemThumbnail} from '../helper/gandi/gandi-thumbnails';
import {isBitmap} from '../lib/format';

const PANEL_WIDTH_STORAGE_KEY = 'paintGandi.panelWidth';
const PANEL_MIN_WIDTH = 176;
const PANEL_COLLAPSED_WIDTH = 24;
const PANEL_MAX_WIDTH = 480;
const PANEL_DEFAULT_WIDTH = 232;
// Roughly the smallest the canvas column can get (canvas min-width 402 + borders/margins).
const MIN_CANVAS_COLUMN_WIDTH = 424;

const clampPanelWidth = value => Math.max(
    PANEL_MIN_WIDTH,
    Math.min(PANEL_MAX_WIDTH, Math.round(value))
);

const readPanelWidth = () => {
    try {
        const stored = Number(window.localStorage.getItem(PANEL_WIDTH_STORAGE_KEY));
        if (Number.isFinite(stored) && stored > 0) return clampPanelWidth(stored);
    } catch (error) {
        // Storage unavailable: fall back to the default width.
    }
    return PANEL_DEFAULT_WIDTH;
};

class GandiPanel extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, [
            'getLayerThumbnail',
            'handleAlign',
            'handleBoolean',
            'handleCenterOnCanvas',
            'handleCollapseToggle',
            'handleDeleteSelected',
            'handleExportClick',
            'handleExportFormatChange',
            'handleExportScaleChange',
            'handleLockAspectToggle',
            'handleOrderChange',
            'handleRenameLayer',
            'handleRenameStart',
            'handleResizeEnd',
            'handleResizeMove',
            'handleResizeStart',
            'handleSelectLayer',
            'handleTabChange',
            'handleToggleExpand',
            'handleToggleLocked',
            'handleToggleVisible',
            'handleTransformSubmit',
            'processThumbnailQueue',
            'scheduleThumbnailProcessing'
        ]);
        this.state = {
            activeTab: 'design',
            collapsed: false,
            expandedGroups: [],
            exportFormat: 'png',
            exportScale: 1,
            exporting: false,
            renamingId: null,
            resizing: false,
            width: readPanelWidth()
        };
        this.unmounted = false;
        this.thumbnailQueue = new Map();
        this.thumbnailTimer = null;
        this.resizeStartX = null;
        this.resizeStartWidth = 0;
        this.resizeMaxWidth = PANEL_MAX_WIDTH;
        this.resizeWidth = this.state.width;
    }
    componentDidMount () {
        if (this.thumbnailQueue.size) {
            this.scheduleThumbnailProcessing();
        }
    }
    componentDidUpdate () {
        if (this.thumbnailQueue.size) {
            this.scheduleThumbnailProcessing();
        }
    }
    componentWillUnmount () {
        this.unmounted = true;
        if (this.thumbnailTimer) {
            window.clearTimeout(this.thumbnailTimer);
            this.thumbnailTimer = null;
        }
        this.stopResizeListeners();
    }
    getLayerThumbnail (layer) {
        if (!layer || !layer.item) return null;
        const result = getItemThumbnail(layer.item);
        if (result.pending) {
            this.thumbnailQueue.set(layer.item.id, layer.item);
            this.scheduleThumbnailProcessing();
        }
        return result.url;
    }
    scheduleThumbnailProcessing () {
        if (this.thumbnailTimer) return;
        this.thumbnailTimer = window.setTimeout(this.processThumbnailQueue, 60);
    }
    processThumbnailQueue () {
        this.thumbnailTimer = null;
        if (this.unmounted) return;
        const start = Date.now();
        let changed = false;
        for (const entry of this.thumbnailQueue) {
            const id = entry[0];
            const item = entry[1];
            this.thumbnailQueue.delete(id);
            if (item && item.parent) {
                if (generateItemThumbnail(item)) changed = true;
            }
            if (Date.now() - start >= 8) break;
        }
        if (changed && !this.unmounted) {
            this.forceUpdate();
        }
        if (this.thumbnailQueue.size && !this.unmounted && !this.thumbnailTimer) {
            this.thumbnailTimer = window.setTimeout(this.processThumbnailQueue, 16);
        }
    }
    commit () {
        this.props.onUpdateImage();
        this.props.setSelectedItems(this.props.format);
        this.forceUpdate();
    }
    stopResizeListeners () {
        window.removeEventListener('mousemove', this.handleResizeMove);
        window.removeEventListener('mouseup', this.handleResizeEnd);
        if (typeof document !== 'undefined' && document.body) {
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
        }
    }
    handleResizeStart (event) {
        if (typeof event.button === 'number' && event.button !== 0) return;
        event.preventDefault();
        this.resizeStartX = event.clientX;
        this.resizeStartWidth = this.state.width;
        this.resizeWidth = this.state.width;
        const host = event.currentTarget ? event.currentTarget.parentElement : null;
        const controls = host ? host.previousElementSibling : null;
        const controlsWidth = controls ? controls.getBoundingClientRect().width : 0;
        // Stop widening before the canvas column would overflow the editor row.
        this.resizeMaxWidth = Math.max(PANEL_MIN_WIDTH, Math.min(
            PANEL_MAX_WIDTH,
            Math.round(this.state.width + Math.max(0, controlsWidth - MIN_CANVAS_COLUMN_WIDTH))
        ));
        this.setState({resizing: true});
        window.addEventListener('mousemove', this.handleResizeMove);
        window.addEventListener('mouseup', this.handleResizeEnd);
        if (document.body) {
            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';
        }
    }
    handleResizeMove (event) {
        if (this.resizeStartX === null) return;
        const requested = this.resizeStartWidth + (this.resizeStartX - event.clientX);
        const width = clampPanelWidth(Math.min(requested, this.resizeMaxWidth));
        if (width !== this.resizeWidth) {
            this.resizeWidth = width;
            this.setState({width});
        }
    }
    handleResizeEnd () {
        if (this.resizeStartX === null) return;
        this.resizeStartX = null;
        this.stopResizeListeners();
        try {
            window.localStorage.setItem(PANEL_WIDTH_STORAGE_KEY, String(this.resizeWidth));
        } catch (error) {
            // Ignore storage failures; the width still applies for this session.
        }
        this.setState({resizing: false, width: this.resizeWidth});
    }
    handleTransformSubmit (field, value) {
        if (applyTransformField(field, Number(value))) {
            this.commit();
        }
    }
    handleLockAspectToggle () {
        if (toggleAspectRatioLock()) {
            this.props.onUpdateImage();
            this.forceUpdate();
        }
    }
    handleCollapseToggle () {
        this.setState(prevState => ({collapsed: !prevState.collapsed}));
    }
    handleCenterOnCanvas () {
        if (centerSelection()) {
            this.commit();
        }
    }
    handleAlign (action) {
        if (alignSelection(action)) {
            this.commit();
        }
    }
    handleBoolean (operation) {
        if (applyBooleanOperation(operation)) {
            this.commit();
        }
    }
    handleTabChange (tab) {
        if (tab !== 'design' && tab !== 'layers') return;
        if (tab !== this.state.activeTab) {
            this.setState({activeTab: tab, renamingId: null});
        }
    }
    handleExportFormatChange (format) {
        if (format !== 'png' && format !== 'svg') return;
        this.setState({exportFormat: format});
    }
    handleExportScaleChange (scale) {
        const value = Number(scale);
        if (value !== 1 && value !== 2 && value !== 4) return;
        this.setState({exportScale: value});
    }
    handleExportClick () {
        if (this.state.exporting) return;
        this.setState({exporting: true});
        exportArtwork({
            format: this.state.exportFormat,
            scale: this.state.exportScale,
            name: this.props.name
        })
            .catch(() => false)
            .then(() => {
                if (!this.unmounted) {
                    this.setState({exporting: false});
                }
            });
    }
    handleOrderChange (action) {
        switch (action) {
        case 'forward':
            if (shouldShowBringForward()) {
                bringForward(this.props.onUpdateImage);
                this.forceUpdate();
            }
            break;
        case 'backward':
            if (shouldShowSendBackward()) {
                sendBackward(this.props.onUpdateImage);
                this.forceUpdate();
            }
            break;
        case 'front':
            bringToFront(this.props.onUpdateImage);
            this.forceUpdate();
            break;
        case 'back':
            sendToBack(this.props.onUpdateImage);
            this.forceUpdate();
            break;
        default:
            break;
        }
    }
    handleToggleExpand (id) {
        this.setState(prevState => {
            const index = prevState.expandedGroups.indexOf(id);
            return {
                expandedGroups: index === -1 ?
                    prevState.expandedGroups.concat(id) :
                    prevState.expandedGroups.filter(entry => entry !== id)
            };
        });
    }
    handleRenameStart (id) {
        this.setState({renamingId: id});
    }
    handleRenameLayer (id, value) {
        if (typeof value === 'string') {
            if (renameLayerItem(id, value)) {
                this.forceUpdate();
            }
        }
        this.setState({renamingId: null});
    }
    handleSelectLayer (id, additive) {
        if (selectRootItemById(id, additive)) {
            this.props.setSelectedItems(this.props.format);
            this.forceUpdate();
        }
    }
    handleToggleVisible (id) {
        if (toggleItemVisible(id)) {
            this.props.onUpdateImage();
            this.forceUpdate();
        }
    }
    handleToggleLocked (id) {
        if (toggleItemLocked(id)) {
            this.props.setSelectedItems(this.props.format);
            this.forceUpdate();
        }
    }
    handleDeleteSelected () {
        if (deleteSelectedRoots()) {
            this.commit();
        }
    }
    render () {
        const hostWidth = this.state.collapsed ? PANEL_COLLAPSED_WIDTH : this.state.width;
        const hostStyle = {
            width: `${hostWidth}px`,
            flexBasis: `${hostWidth}px`
        };
        const layers = this.state.activeTab === 'layers' ?
            getLayerList({expanded: this.state.expandedGroups}) : [];
        return (
            <div
                className={classNames(styles.host, {
                    [styles.hostCollapsed]: this.state.collapsed,
                    [styles.hostResizing]: this.state.resizing
                })}
                style={hostStyle}
            >
                <GandiPanelComponent
                    activeTab={this.state.activeTab}
                    canMoveBackward={shouldShowSendBackward()}
                    canMoveForward={shouldShowBringForward()}
                    className={classNames(this.props.className, {
                        [styles.panelCollapsed]: this.state.collapsed
                    })}
                    collapsed={this.state.collapsed}
                    exportFormat={this.state.exportFormat}
                    exportScale={this.state.exportScale}
                    exporting={this.state.exporting}
                    getThumbnail={this.getLayerThumbnail}
                    info={getSelectionInfo()}
                    layers={layers}
                    onAlign={this.handleAlign}
                    onCenterOnCanvas={this.handleCenterOnCanvas}
                    onCollapseToggle={this.handleCollapseToggle}
                    onLockAspectToggle={this.handleLockAspectToggle}
                    onBoolean={this.handleBoolean}
                    onDeleteSelected={this.handleDeleteSelected}
                    onExport={this.handleExportClick}
                    onExportFormatChange={this.handleExportFormatChange}
                    onExportScaleChange={this.handleExportScaleChange}
                    onOrderChange={this.handleOrderChange}
                    onRenameLayer={this.handleRenameLayer}
                    onRenameStart={this.handleRenameStart}
                    onSelectLayer={this.handleSelectLayer}
                    onTabChange={this.handleTabChange}
                    onToggleExpand={this.handleToggleExpand}
                    onToggleLocked={this.handleToggleLocked}
                    onToggleVisible={this.handleToggleVisible}
                    onTransformSubmit={this.handleTransformSubmit}
                    panelStyle={{width: `${this.state.width}px`}}
                    renamingId={this.state.renamingId}
                />
                {this.state.collapsed ? null : (
                    <button
                        className={classNames(styles.resizer, {
                            [styles.resizerActive]: this.state.resizing
                        })}
                        type="button"
                        onMouseDown={this.handleResizeStart}
                    />
                )}
            </div>
        );
    }
}

GandiPanel.propTypes = {
    className: PropTypes.string,
    format: PropTypes.string,
    name: PropTypes.string,
    onUpdateImage: PropTypes.func.isRequired,
    // Listen on selected items so the panel refreshes when the selection changes
    // eslint-disable-next-line react/no-unused-prop-types
    selectedItems: PropTypes.arrayOf(PropTypes.instanceOf(paper.Item)),
    setSelectedItems: PropTypes.func.isRequired
};

const mapStateToProps = state => ({
    format: state.scratchPaint.format,
    selectedItems: state.scratchPaint.selectedItems,
    // Updated on every image update/import; listening to it refreshes the layer list even
    // when the selection did not change (for example right after loading a costume).
    viewBounds: state.scratchPaint.viewBounds
});
const mapDispatchToProps = dispatch => ({
    setSelectedItems: format => {
        dispatch(setSelectedItemsAction(getSelectedLeafItems(), isBitmap(format)));
    }
});

export default connect(
    mapStateToProps,
    mapDispatchToProps
)(GandiPanel);
