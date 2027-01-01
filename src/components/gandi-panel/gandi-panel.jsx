import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import {defineMessages, injectIntl, intlShape} from 'react-intl';

import Button from '../button/button.jsx';
import Input from '../forms/input.jsx';
import Label from '../forms/label.jsx';
import LiveInputHOC from '../forms/live-input-hoc.jsx';
import styles from './gandi-panel.css';
import LayerIcon from './layer-icon.jsx';

import alignLeftIcon from './icons/align-left.svg';
import alignCentreXIcon from './icons/align-centre-x.svg';
import alignRightIcon from './icons/align-right.svg';
import alignTopIcon from './icons/align-top.svg';
import alignCentreYIcon from './icons/align-centre-y.svg';
import alignBottomIcon from './icons/align-bottom.svg';
import distributeHIcon from './icons/distribute-h.svg';
import distributeVIcon from './icons/distribute-v.svg';
import unionIcon from './icons/union.svg';
import subtractIcon from './icons/subtract.svg';
import intersectIcon from './icons/intersect.svg';
import excludeIcon from './icons/exclude.svg';
import divideIcon from './icons/divide.svg';
import trimIcon from './icons/trim.svg';
import cropIcon from './icons/crop.svg';
import minusBackIcon from './icons/minus-back.svg';

const LiveInput = LiveInputHOC(Input);
const EXPORT_SCALES = [1, 2, 4];
const LAYER_ROW_HEIGHT = 26;
const LAYER_OVERSCAN = 6;
const LAYER_KIND_MESSAGES = {
    text: 'layerText',
    raster: 'layerImage',
    compound: 'layerCompound',
    group: 'layerGroup',
    roundedRect: 'layerRoundedRect',
    path: 'layerPath'
};

const messages = defineMessages({
    title: {
        defaultMessage: 'Design',
        description: 'Title of the Gandi style design panel',
        id: 'paint.gandi.title'
    },
    transform: {
        defaultMessage: 'Transform',
        description: 'Section title for the transform fields',
        id: 'paint.gandi.transform'
    },
    lockAspectRatio: {
        defaultMessage: 'Lock aspect ratio',
        description: 'Tooltip for the button that locks the width/height ratio',
        id: 'paint.gandi.lockAspectRatio'
    },
    unlockAspectRatio: {
        defaultMessage: 'Unlock aspect ratio',
        description: 'Tooltip for the button that unlocks the width/height ratio',
        id: 'paint.gandi.unlockAspectRatio'
    },
    centerOnCanvas: {
        defaultMessage: 'Center',
        description: 'Tooltip for the button that centres the selection on the canvas',
        id: 'paint.gandi.centerOnCanvas'
    },
    collapsePanel: {
        defaultMessage: 'Collapse panel',
        description: 'Tooltip for the button that collapses the design panel to the right',
        id: 'paint.gandi.collapsePanel'
    },
    expandPanel: {
        defaultMessage: 'Expand panel',
        description: 'Tooltip for the button that expands the collapsed design panel',
        id: 'paint.gandi.expandPanel'
    },
    positionX: {
        defaultMessage: 'X',
        description: 'Label for the horizontal position field',
        id: 'paint.gandi.x'
    },
    positionY: {
        defaultMessage: 'Y',
        description: 'Label for the vertical position field',
        id: 'paint.gandi.y'
    },
    width: {
        defaultMessage: 'W',
        description: 'Label for the width field',
        id: 'paint.gandi.width'
    },
    height: {
        defaultMessage: 'H',
        description: 'Label for the height field',
        id: 'paint.gandi.height'
    },
    arrange: {
        defaultMessage: 'Arrange',
        description: 'Section title for align, distribute and flip',
        id: 'paint.gandi.arrange'
    },
    alignLeft: {
        defaultMessage: 'Left',
        description: 'Align selection to the left',
        id: 'paint.gandi.alignLeft'
    },
    alignCentreX: {
        defaultMessage: 'Center',
        description: 'Align selection horizontally to the centre',
        id: 'paint.gandi.alignCentreX'
    },
    alignRight: {
        defaultMessage: 'Right',
        description: 'Align selection to the right',
        id: 'paint.gandi.alignRight'
    },
    alignTop: {
        defaultMessage: 'Top',
        description: 'Align selection to the top',
        id: 'paint.gandi.alignTop'
    },
    alignCentreY: {
        defaultMessage: 'Middle',
        description: 'Align selection vertically to the middle',
        id: 'paint.gandi.alignCentreY'
    },
    alignBottom: {
        defaultMessage: 'Bottom',
        description: 'Align selection to the bottom',
        id: 'paint.gandi.alignBottom'
    },
    distributeH: {
        defaultMessage: 'Dist H',
        description: 'Distribute selection horizontally',
        id: 'paint.gandi.distributeH'
    },
    distributeV: {
        defaultMessage: 'Dist V',
        description: 'Distribute selection vertically',
        id: 'paint.gandi.distributeV'
    },
    combine: {
        defaultMessage: 'Combine',
        description: 'Section title for boolean operations and the pathfinder',
        id: 'paint.gandi.combine'
    },
    union: {
        defaultMessage: 'Union',
        description: 'Boolean union of the selected shapes',
        id: 'paint.gandi.union'
    },
    subtract: {
        defaultMessage: 'Subtract',
        description: 'Boolean subtract of the selected shapes',
        id: 'paint.gandi.subtract'
    },
    intersect: {
        defaultMessage: 'Intersect',
        description: 'Boolean intersection of the selected shapes',
        id: 'paint.gandi.intersect'
    },
    exclude: {
        defaultMessage: 'Exclude',
        description: 'Boolean exclusion of the selected shapes',
        id: 'paint.gandi.exclude'
    },
    divide: {
        defaultMessage: 'Divide',
        description: 'Pathfinder divide of two shapes',
        id: 'paint.gandi.divide'
    },
    trim: {
        defaultMessage: 'Trim',
        description: 'Pathfinder trim of the selected shapes',
        id: 'paint.gandi.trim'
    },
    crop: {
        defaultMessage: 'Crop',
        description: 'Pathfinder crop of the selected shapes',
        id: 'paint.gandi.crop'
    },
    minusBack: {
        defaultMessage: 'Minus Back',
        description: 'Pathfinder minus back of the selected shapes',
        id: 'paint.gandi.minusBack'
    },
    layers: {
        defaultMessage: 'Layers',
        description: 'Section title of the layer list',
        id: 'paint.gandi.layers'
    },
    layerPath: {
        defaultMessage: 'Path',
        description: 'Default layer name for a path item',
        id: 'paint.gandi.layerPath'
    },
    layerText: {
        defaultMessage: 'Text',
        description: 'Default layer name for a text item',
        id: 'paint.gandi.layerText'
    },
    layerImage: {
        defaultMessage: 'Image',
        description: 'Default layer name for an image item',
        id: 'paint.gandi.layerImage'
    },
    layerCompound: {
        defaultMessage: 'Compound Path',
        description: 'Default layer name for a compound path item',
        id: 'paint.gandi.layerCompound'
    },
    layerGroup: {
        defaultMessage: 'Group',
        description: 'Default layer name for a group item',
        id: 'paint.gandi.layerGroup'
    },
    layerRoundedRect: {
        defaultMessage: 'Rounded Rectangle',
        description: 'Default layer name for a rounded rectangle item',
        id: 'paint.gandi.layerRoundedRect'
    },
    show: {
        defaultMessage: 'Show layer',
        description: 'Tooltip for the layer visibility button when the layer is hidden',
        id: 'paint.gandi.show'
    },
    hide: {
        defaultMessage: 'Hide layer',
        description: 'Tooltip for the layer visibility button when the layer is visible',
        id: 'paint.gandi.hide'
    },
    lock: {
        defaultMessage: 'Lock layer',
        description: 'Tooltip for the layer lock button when the layer is unlocked',
        id: 'paint.gandi.lock'
    },
    unlock: {
        defaultMessage: 'Unlock layer',
        description: 'Tooltip for the layer lock button when the layer is locked',
        id: 'paint.gandi.unlock'
    },
    bringForward: {
        defaultMessage: 'Bring forward',
        description: 'Button that moves the selected layers forward by one',
        id: 'paint.gandi.bringForward'
    },
    sendBackward: {
        defaultMessage: 'Send backward',
        description: 'Button that moves the selected layers backward by one',
        id: 'paint.gandi.sendBackward'
    },
    bringToFront: {
        defaultMessage: 'Bring to front',
        description: 'Button that moves the selected layers to the front',
        id: 'paint.gandi.bringToFront'
    },
    sendToBack: {
        defaultMessage: 'Send to back',
        description: 'Button that moves the selected layers to the back',
        id: 'paint.gandi.sendToBack'
    },
    deleteSelected: {
        defaultMessage: 'Delete selection',
        description: 'Button that deletes the selected shapes',
        id: 'paint.gandi.deleteSelected'
    },
    export: {
        defaultMessage: 'Export',
        description: 'Section title for exporting the artwork or selection',
        id: 'paint.gandi.export'
    },
    format: {
        defaultMessage: 'Format',
        description: 'Label for the export file format',
        id: 'paint.gandi.format'
    },
    png: {
        defaultMessage: 'PNG',
        description: 'Label for the PNG export format option',
        id: 'paint.gandi.png'
    },
    svg: {
        defaultMessage: 'SVG',
        description: 'Label for the SVG export format option',
        id: 'paint.gandi.svg'
    },
    exportSelected: {
        defaultMessage: 'Export selected',
        description: 'Button that exports only the selected shapes',
        id: 'paint.gandi.exportSelected'
    },
    exportAll: {
        defaultMessage: 'Export artwork',
        description: 'Button that exports the whole artwork',
        id: 'paint.gandi.exportAll'
    }
});

class GandiPanelComponent extends React.Component {
    constructor (props) {
        super(props);
        this.makeTransformSubmit = this.makeTransformSubmit.bind(this);
        this.handleCenterClick = this.handleCenterClick.bind(this);
        this.handleLockAspectClick = this.handleLockAspectClick.bind(this);
        this.makeAlignClick = this.makeAlignClick.bind(this);
        this.makeBooleanClick = this.makeBooleanClick.bind(this);
        this.makeExportFormatClick = this.makeExportFormatClick.bind(this);
        this.makeExportScaleClick = this.makeExportScaleClick.bind(this);
        this.makeTabClick = this.makeTabClick.bind(this);
        this.makeLayerClick = this.makeLayerClick.bind(this);
        this.makeLayerDoubleClick = this.makeLayerDoubleClick.bind(this);
        this.makeLayerToggle = this.makeLayerToggle.bind(this);
        this.makeOrderClick = this.makeOrderClick.bind(this);
        this.makeRenameBlur = this.makeRenameBlur.bind(this);
        this.makeRenameKeyDown = this.makeRenameKeyDown.bind(this);
        this.makeToggleExpandClick = this.makeToggleExpandClick.bind(this);
        this.handleDeleteSelectedClick = this.handleDeleteSelectedClick.bind(this);
        this.handleExportClick = this.handleExportClick.bind(this);
        this.handleLayerListScroll = this.handleLayerListScroll.bind(this);
        this.handleStopClickPropagation = this.handleStopClickPropagation.bind(this);
        this.measureLayerList = this.measureLayerList.bind(this);
        this.setLayerListRef = this.setLayerListRef.bind(this);
        this.state = {
            layerScrollTop: 0,
            layerViewportHeight: 320
        };
        this.layerListEl = null;
        this.layerListObserver = null;
        this.scrollFrame = null;
        this.pendingScrollTop = 0;
    }
    componentWillUnmount () {
        if (this.layerListObserver) {
            this.layerListObserver.disconnect();
            this.layerListObserver = null;
        }
        if (this.scrollFrame) {
            window.cancelAnimationFrame(this.scrollFrame);
            this.scrollFrame = null;
        }
    }
    setLayerListRef (element) {
        if (this.layerListEl === element) return;
        if (this.layerListObserver) {
            this.layerListObserver.disconnect();
            this.layerListObserver = null;
        }
        this.layerListEl = element;
        if (!element) return;
        // A freshly mounted list (first open or coming back from the Design tab) starts at the top.
        this.pendingScrollTop = 0;
        if (this.state.layerScrollTop !== 0) this.setState({layerScrollTop: 0});
        this.measureLayerList();
        if (typeof ResizeObserver !== 'undefined') {
            this.layerListObserver = new ResizeObserver(this.measureLayerList);
            this.layerListObserver.observe(element);
        }
    }
    measureLayerList () {
        if (!this.layerListEl || this.props.activeTab !== 'layers') return;
        const height = this.layerListEl.clientHeight;
        if (height > 0 && Math.abs(height - this.state.layerViewportHeight) > 1) {
            this.setState({layerViewportHeight: height});
        }
    }
    handleLayerListScroll (event) {
        this.pendingScrollTop = event.currentTarget.scrollTop;
        if (this.scrollFrame) return;
        this.scrollFrame = window.requestAnimationFrame(() => {
            this.scrollFrame = null;
            if (this.state.layerScrollTop !== this.pendingScrollTop) {
                this.setState({layerScrollTop: this.pendingScrollTop});
            }
        });
    }
    makeTransformSubmit (field) {
        return value => this.props.onTransformSubmit(field, value);
    }
    handleCenterClick () {
        this.props.onCenterOnCanvas();
    }
    handleLockAspectClick () {
        this.props.onLockAspectToggle();
    }
    makeAlignClick (action) {
        return () => this.props.onAlign(action);
    }
    makeBooleanClick (operation) {
        return () => this.props.onBoolean(operation);
    }
    makeExportFormatClick (format) {
        return () => this.props.onExportFormatChange(format);
    }
    makeExportScaleClick (scale) {
        return () => this.props.onExportScaleChange(scale);
    }
    handleExportClick () {
        this.props.onExport();
    }
    makeTabClick (tab) {
        return () => this.props.onTabChange(tab);
    }
    makeLayerClick (id) {
        return event => this.props.onSelectLayer(id, Boolean(event.ctrlKey || event.metaKey || event.shiftKey));
    }
    getLayerLabel (layer) {
        if (layer.label) return layer.label;
        const messageKey = LAYER_KIND_MESSAGES[layer.kind] || 'layerPath';
        return this.props.intl.formatMessage(messages[messageKey]);
    }
    makeLayerToggle (handler, id) {
        return event => {
            event.stopPropagation();
            handler(id);
        };
    }
    makeLayerDoubleClick (id) {
        return event => {
            event.stopPropagation();
            this.props.onRenameStart(id);
        };
    }
    makeToggleExpandClick (id) {
        return event => {
            event.stopPropagation();
            this.props.onToggleExpand(id);
        };
    }
    makeOrderClick (action) {
        return () => this.props.onOrderChange(action);
    }
    makeRenameKeyDown () {
        return event => {
            event.stopPropagation();
            if (event.key === 'Enter') {
                event.currentTarget.blur();
            } else if (event.key === 'Escape') {
                this.renameCancelled = true;
                event.currentTarget.blur();
            }
        };
    }
    makeRenameBlur (layer) {
        return event => {
            const cancelled = this.renameCancelled;
            this.renameCancelled = false;
            const value = event.currentTarget.value;
            if (cancelled || value === this.getLayerLabel(layer)) {
                this.props.onRenameLayer(layer.id, null);
            } else {
                this.props.onRenameLayer(layer.id, value);
            }
        };
    }
    handleStopClickPropagation (event) {
        event.stopPropagation();
    }
    handleDeleteSelectedClick () {
        this.props.onDeleteSelected();
    }
    render () {
        const {intl, info, disabled} = this.props;
        const hasSelection = info.count > 0;
        const alignButtons = [
            {action: 'left', label: messages.alignLeft, icon: alignLeftIcon},
            {action: 'centreX', label: messages.alignCentreX, icon: alignCentreXIcon},
            {action: 'right', label: messages.alignRight, icon: alignRightIcon},
            {action: 'top', label: messages.alignTop, icon: alignTopIcon},
            {action: 'centreY', label: messages.alignCentreY, icon: alignCentreYIcon},
            {action: 'bottom', label: messages.alignBottom, icon: alignBottomIcon}
        ];
        const booleanButtons = [
            {op: 'union', label: messages.union, icon: unionIcon},
            {op: 'subtract', label: messages.subtract, icon: subtractIcon},
            {op: 'intersect', label: messages.intersect, icon: intersectIcon},
            {op: 'exclude', label: messages.exclude, icon: excludeIcon},
            {op: 'divide', label: messages.divide, icon: divideIcon},
            {op: 'trim', label: messages.trim, icon: trimIcon},
            {op: 'crop', label: messages.crop, icon: cropIcon},
            {op: 'minusBack', label: messages.minusBack, icon: minusBackIcon}
        ];
        const totalLayers = this.props.layers.length;
        const viewportHeight = Math.max(this.state.layerViewportHeight, LAYER_ROW_HEIGHT);
        const maxScroll = Math.max(0, (totalLayers * LAYER_ROW_HEIGHT) - viewportHeight);
        const scrollTop = Math.min(this.state.layerScrollTop, maxScroll);
        const firstVisible = Math.max(
            0,
            Math.floor(scrollTop / LAYER_ROW_HEIGHT) - LAYER_OVERSCAN
        );
        const lastVisible = Math.min(
            totalLayers,
            Math.ceil((scrollTop + viewportHeight) / LAYER_ROW_HEIGHT) + LAYER_OVERSCAN
        );
        const visibleLayers = totalLayers === 0 ? [] :
            this.props.layers.slice(firstVisible, lastVisible).map(layer => ({
                ...layer,
                thumbnail: this.props.getThumbnail(layer)
            }));
        return (
            <React.Fragment>
                {this.props.collapsed ? (
                    <button
                        className={styles.expandTab}
                        title={intl.formatMessage(messages.expandPanel)}
                        type="button"
                        onClick={this.props.onCollapseToggle}
                    >
                        <LayerIcon
                            size={12}
                            type="caret"
                        />
                    </button>
                ) : null}
                <div
                    className={classNames(styles.panel, this.props.className)}
                    style={this.props.panelStyle}
                >
                    <div className={styles.tabBar}>
                        <Button
                            className={classNames(styles.tab, {
                                [styles.tabActive]: this.props.activeTab === 'design'
                            })}
                            onClick={this.makeTabClick('design')}
                        >
                            {intl.formatMessage(messages.title)}
                        </Button>
                        <Button
                            className={classNames(styles.tab, {
                                [styles.tabActive]: this.props.activeTab === 'layers'
                            })}
                            onClick={this.makeTabClick('layers')}
                        >
                            {intl.formatMessage(messages.layers)}
                        </Button>
                        <button
                            className={styles.collapseButton}
                            title={intl.formatMessage(messages.collapsePanel)}
                            type="button"
                            onClick={this.props.onCollapseToggle}
                        >
                            <LayerIcon
                                size={12}
                                type="caret"
                            />
                        </button>
                    </div>

                    {this.props.activeTab === 'design' ? (
                        <div className={styles.designScroll}>
                            {/* Transform */}
                            <div className={styles.section}>
                                <div
                                    className={styles.sectionTitle}
                                    title={intl.formatMessage(messages.transform)}
                                >
                                    {intl.formatMessage(messages.transform)}
                                </div>
                                <div className={styles.fieldGrid}>
                                    <Label text={intl.formatMessage(messages.positionX)}>
                                        <LiveInput
                                            small
                                            disabled={!hasSelection}
                                            step="1"
                                            type="number"
                                            value={info.x}
                                            onSubmit={this.makeTransformSubmit('x')}
                                        />
                                    </Label>
                                    <Label text={intl.formatMessage(messages.positionY)}>
                                        <LiveInput
                                            small
                                            disabled={!hasSelection}
                                            step="1"
                                            type="number"
                                            value={info.y}
                                            onSubmit={this.makeTransformSubmit('y')}
                                        />
                                        <button
                                            className={styles.lockButton}
                                            disabled={!hasSelection}
                                            title={intl.formatMessage(messages.centerOnCanvas)}
                                            type="button"
                                            onClick={this.handleCenterClick}
                                        >
                                            <LayerIcon
                                                size={12}
                                                type="center"
                                            />
                                        </button>
                                    </Label>
                                    <Label text={intl.formatMessage(messages.width)}>
                                        <LiveInput
                                            small
                                            disabled={!hasSelection}
                                            min="1"
                                            step="1"
                                            type="number"
                                            value={info.width}
                                            onSubmit={this.makeTransformSubmit('width')}
                                        />
                                    </Label>
                                    <Label text={intl.formatMessage(messages.height)}>
                                        <LiveInput
                                            small
                                            disabled={!hasSelection}
                                            min="1"
                                            step="1"
                                            type="number"
                                            value={info.height}
                                            onSubmit={this.makeTransformSubmit('height')}
                                        />
                                        <button
                                            className={classNames(styles.lockButton, {
                                                [styles.lockButtonActive]: info.lockAspectRatio
                                            })}
                                            disabled={!hasSelection}
                                            title={intl.formatMessage(
                                                info.lockAspectRatio ?
                                                    messages.unlockAspectRatio : messages.lockAspectRatio
                                            )}
                                            type="button"
                                            onClick={this.handleLockAspectClick}
                                        >
                                            <LayerIcon
                                                size={12}
                                                type={info.lockAspectRatio ? 'lock' : 'lockOpen'}
                                            />
                                        </button>
                                    </Label>
                                </div>
                            </div>

                            {/* Arrange */}
                            <div className={styles.section}>
                                <div
                                    className={styles.sectionTitle}
                                    title={intl.formatMessage(messages.arrange)}
                                >
                                    {intl.formatMessage(messages.arrange)}
                                </div>
                                <div className={styles.buttonGrid}>
                                    {alignButtons.map(button => (
                                        <Button
                                            key={button.action}
                                            className={classNames(styles.chip, styles.iconChip)}
                                            disabled={disabled || !info.canAlign}
                                            title={intl.formatMessage(button.label)}
                                            onClick={this.makeAlignClick(button.action)}
                                        >
                                            <img
                                                alt=""
                                                className={styles.chipIcon}
                                                draggable={false}
                                                src={button.icon}
                                            />
                                            <span className={styles.chipLabel}>
                                                {intl.formatMessage(button.label)}
                                            </span>
                                        </Button>
                                    ))}
                                    <Button
                                        className={classNames(styles.chip, styles.iconChip)}
                                        disabled={disabled || !info.canDistribute}
                                        title={intl.formatMessage(messages.distributeH)}
                                        onClick={this.makeAlignClick('distributeH')}
                                    >
                                        <img
                                            alt=""
                                            className={styles.chipIcon}
                                            draggable={false}
                                            src={distributeHIcon}
                                        />
                                        <span className={styles.chipLabel}>
                                            {intl.formatMessage(messages.distributeH)}
                                        </span>
                                    </Button>
                                    <Button
                                        className={classNames(styles.chip, styles.iconChip)}
                                        disabled={disabled || !info.canDistribute}
                                        title={intl.formatMessage(messages.distributeV)}
                                        onClick={this.makeAlignClick('distributeV')}
                                    >
                                        <img
                                            alt=""
                                            className={styles.chipIcon}
                                            draggable={false}
                                            src={distributeVIcon}
                                        />
                                        <span className={styles.chipLabel}>
                                            {intl.formatMessage(messages.distributeV)}
                                        </span>
                                    </Button>
                                </div>

                            </div>

                            {/* Boolean + pathfinder */}
                            <div className={styles.section}>
                                <div
                                    className={styles.sectionTitle}
                                    title={intl.formatMessage(messages.combine)}
                                >
                                    {intl.formatMessage(messages.combine)}
                                </div>
                                <div className={styles.buttonGrid}>
                                    {booleanButtons.map(button => (
                                        <Button
                                            key={button.op}
                                            className={classNames(styles.chip, styles.iconChip)}
                                            disabled={disabled || !info.canBoolean ||
                                        (button.op === 'divide' && info.count !== 2)}
                                            title={intl.formatMessage(button.label)}
                                            onClick={this.makeBooleanClick(button.op)}
                                        >
                                            <img
                                                alt=""
                                                className={styles.chipIcon}
                                                draggable={false}
                                                src={button.icon}
                                            />
                                            <span className={styles.chipLabel}>
                                                {intl.formatMessage(button.label)}
                                            </span>
                                        </Button>
                                    ))}
                                </div>
                            </div>

                            {/* Export */}
                            <div className={styles.section}>
                                <div
                                    className={styles.sectionTitle}
                                    title={intl.formatMessage(messages.export)}
                                >
                                    {intl.formatMessage(messages.export)}
                                </div>
                                <div className={styles.exportRow}>
                                    <span className={styles.smallLabel}>
                                        {intl.formatMessage(messages.format)}
                                    </span>
                                    <div className={styles.segmented}>
                                        <Button
                                            className={classNames(styles.segment, {
                                                [styles.segmentActive]: this.props.exportFormat === 'png'
                                            })}
                                            title={intl.formatMessage(messages.png)}
                                            onClick={this.makeExportFormatClick('png')}
                                        >
                                            {intl.formatMessage(messages.png)}
                                        </Button>
                                        <Button
                                            className={classNames(styles.segment, {
                                                [styles.segmentActive]: this.props.exportFormat === 'svg'
                                            })}
                                            title={intl.formatMessage(messages.svg)}
                                            onClick={this.makeExportFormatClick('svg')}
                                        >
                                            {intl.formatMessage(messages.svg)}
                                        </Button>
                                    </div>
                                    {this.props.exportFormat === 'png' ? (
                                        <div className={styles.segmented}>
                                            {EXPORT_SCALES.map(scale => (
                                                <Button
                                                    key={scale}
                                                    className={classNames(styles.segment, {
                                                        [styles.segmentActive]: this.props.exportScale === scale
                                                    })}
                                                    onClick={this.makeExportScaleClick(scale)}
                                                >
                                                    {`${scale}\u00D7`}
                                                </Button>
                                            ))}
                                        </div>
                                    ) : null}
                                </div>
                                <div className={styles.exportAction}>
                                    <Button
                                        className={classNames(styles.chip, styles.chipWide)}
                                        disabled={disabled || this.props.exporting}
                                        onClick={this.handleExportClick}
                                    >
                                        {intl.formatMessage(
                                            hasSelection ? messages.exportSelected : messages.exportAll
                                        )}
                                    </Button>
                                </div>
                            </div>

                        </div>
                    ) : null}

                    {this.props.activeTab === 'layers' ? (
                        <div className={styles.layersPage}>
                            <div className={styles.layersHead}>
                                <span className={styles.layersTitle}>
                                    {intl.formatMessage(messages.layers)}
                                </span>
                                <div className={styles.orderBar}>
                                    <button
                                        className={styles.orderBtn}
                                        disabled={!this.props.canMoveForward}
                                        title={intl.formatMessage(messages.bringForward)}
                                        type="button"
                                        onClick={this.makeOrderClick('forward')}
                                    >
                                        <LayerIcon
                                            size={15}
                                            type="orderForward"
                                        />
                                    </button>
                                    <button
                                        className={styles.orderBtn}
                                        disabled={!this.props.canMoveBackward}
                                        title={intl.formatMessage(messages.sendBackward)}
                                        type="button"
                                        onClick={this.makeOrderClick('backward')}
                                    >
                                        <LayerIcon
                                            size={15}
                                            type="orderBackward"
                                        />
                                    </button>
                                    <span className={styles.orderSep} />
                                    <button
                                        className={styles.orderBtn}
                                        disabled={!this.props.canMoveForward}
                                        title={intl.formatMessage(messages.bringToFront)}
                                        type="button"
                                        onClick={this.makeOrderClick('front')}
                                    >
                                        <LayerIcon
                                            size={15}
                                            type="orderFront"
                                        />
                                    </button>
                                    <button
                                        className={styles.orderBtn}
                                        disabled={!this.props.canMoveBackward}
                                        title={intl.formatMessage(messages.sendToBack)}
                                        type="button"
                                        onClick={this.makeOrderClick('back')}
                                    >
                                        <LayerIcon
                                            size={15}
                                            type="orderBack"
                                        />
                                    </button>
                                </div>
                            </div>
                            <div
                                className={styles.layerListVirtual}
                                ref={this.setLayerListRef}
                                onScroll={this.handleLayerListScroll}
                            >
                                {totalLayers === 0 ? (
                                    <div className={styles.emptyHint}>—</div>
                                ) : (
                                    <div
                                        className={styles.layerListSpacer}
                                        style={{height: `${totalLayers * LAYER_ROW_HEIGHT}px`}}
                                    >
                                        <div
                                            className={styles.layerListWindow}
                                            style={{
                                                transform: `translateY(${firstVisible * LAYER_ROW_HEIGHT}px)`
                                            }}
                                        >
                                            {visibleLayers.map(layer => (

                                                <div
                                                    key={layer.id}
                                                    className={classNames(styles.layerRow, {
                                                        [styles.layerSelected]: layer.selected,
                                                        [styles.layerHidden]: !layer.visible
                                                    })}
                                                    style={{paddingLeft: `${6 + (layer.depth * 14)}px`}}
                                                    role="button"
                                                    onClick={this.makeLayerClick(layer.id)}
                                                    onDoubleClick={this.makeLayerDoubleClick(layer.id)}
                                                >
                                                    {layer.hasChildren ? (
                                                        <button
                                                            className={classNames(styles.layerCaret, {
                                                                [styles.layerCaretOpen]: layer.expanded
                                                            })}
                                                            type="button"
                                                            onClick={this.makeToggleExpandClick(layer.id)}
                                                        >
                                                            <LayerIcon
                                                                size={10}
                                                                type="caret"
                                                            />
                                                        </button>
                                                    ) : <span className={styles.layerCaretSpace} />}
                                                    <span className={styles.layerThumb}>
                                                        {layer.thumbnail ? (
                                                            <img
                                                                alt=""
                                                                draggable={false}
                                                                src={layer.thumbnail}
                                                            />
                                                        ) : null}
                                                    </span>
                                                    {this.props.renamingId === layer.id ? (
                                                        <input
                                                            autoFocus
                                                            className={styles.layerRename}
                                                            defaultValue={this.getLayerLabel(layer)}
                                                            onBlur={this.makeRenameBlur(layer)}
                                                            onClick={this.handleStopClickPropagation}
                                                            onDoubleClick={this.handleStopClickPropagation}
                                                            onKeyDown={this.makeRenameKeyDown()}
                                                        />
                                                    ) : (
                                                        <span className={styles.layerName}>
                                                            {this.getLayerLabel(layer)}
                                                        </span>
                                                    )}
                                                    <button
                                                        className={classNames(styles.layerBtn, {
                                                            [styles.layerBtnActive]: !layer.visible
                                                        })}
                                                        title={intl.formatMessage(
                                                            layer.visible ? messages.hide : messages.show
                                                        )}
                                                        type="button"
                                                        onClick={
                                                            this.makeLayerToggle(
                                                                this.props.onToggleVisible, layer.id
                                                            )
                                                        }
                                                    >
                                                        <LayerIcon
                                                            size={14}
                                                            type={layer.visible ? 'eye' : 'eyeOff'}
                                                        />
                                                    </button>
                                                    <button
                                                        className={classNames(styles.layerBtn, {
                                                            [styles.layerBtnActive]: layer.locked
                                                        })}
                                                        title={intl.formatMessage(
                                                            layer.locked ? messages.unlock : messages.lock
                                                        )}
                                                        type="button"
                                                        onClick={
                                                            this.makeLayerToggle(
                                                                this.props.onToggleLocked, layer.id
                                                            )
                                                        }
                                                    >
                                                        <LayerIcon
                                                            size={13}
                                                            type={layer.locked ? 'lock' : 'lockOpen'}
                                                        />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                            <div className={styles.componentActions}>
                                <Button
                                    className={classNames(styles.chip, styles.chipWide)}
                                    disabled={disabled || !hasSelection}
                                    onClick={this.handleDeleteSelectedClick}
                                >
                                    {intl.formatMessage(messages.deleteSelected)}
                                </Button>
                            </div>
                        </div>
                    ) : null}
                </div>
            </React.Fragment>
        );
    }
}

GandiPanelComponent.propTypes = {
    activeTab: PropTypes.oneOf(['design', 'layers']).isRequired,
    canMoveBackward: PropTypes.bool.isRequired,
    canMoveForward: PropTypes.bool.isRequired,
    className: PropTypes.string,
    collapsed: PropTypes.bool.isRequired,
    disabled: PropTypes.bool,
    exportFormat: PropTypes.oneOf(['png', 'svg']).isRequired,
    exportScale: PropTypes.number.isRequired,
    exporting: PropTypes.bool.isRequired,
    getThumbnail: PropTypes.func.isRequired,
    info: PropTypes.shape({
        count: PropTypes.number.isRequired,
        x: PropTypes.number.isRequired,
        y: PropTypes.number.isRequired,
        width: PropTypes.number.isRequired,
        height: PropTypes.number.isRequired,
        lockAspectRatio: PropTypes.bool.isRequired,
        canAlign: PropTypes.bool.isRequired,
        canDistribute: PropTypes.bool.isRequired,
        canBoolean: PropTypes.bool.isRequired
    }).isRequired,
    intl: intlShape.isRequired,
    layers: PropTypes.arrayOf(PropTypes.shape({
        id: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired,
        label: PropTypes.string.isRequired,
        kind: PropTypes.string.isRequired,
        depth: PropTypes.number.isRequired,
        hasChildren: PropTypes.bool.isRequired,
        expanded: PropTypes.bool.isRequired,
        visible: PropTypes.bool.isRequired,
        locked: PropTypes.bool.isRequired,
        selected: PropTypes.bool.isRequired,
        thumbnail: PropTypes.string
    })).isRequired,
    onAlign: PropTypes.func.isRequired,
    onCenterOnCanvas: PropTypes.func.isRequired,
    onCollapseToggle: PropTypes.func.isRequired,
    onLockAspectToggle: PropTypes.func.isRequired,
    onBoolean: PropTypes.func.isRequired,
    onDeleteSelected: PropTypes.func.isRequired,
    onExport: PropTypes.func.isRequired,
    onExportFormatChange: PropTypes.func.isRequired,
    onExportScaleChange: PropTypes.func.isRequired,
    onOrderChange: PropTypes.func.isRequired,
    onRenameLayer: PropTypes.func.isRequired,
    onRenameStart: PropTypes.func.isRequired,
    onSelectLayer: PropTypes.func.isRequired,
    onTabChange: PropTypes.func.isRequired,
    onToggleExpand: PropTypes.func.isRequired,
    onToggleLocked: PropTypes.func.isRequired,
    onToggleVisible: PropTypes.func.isRequired,
    onTransformSubmit: PropTypes.func.isRequired,
    panelStyle: PropTypes.shape({
        width: PropTypes.string.isRequired
    }).isRequired,
    renamingId: PropTypes.oneOfType([PropTypes.number, PropTypes.string])
};

GandiPanelComponent.defaultProps = {
    disabled: false
};

export default injectIntl(GandiPanelComponent);
