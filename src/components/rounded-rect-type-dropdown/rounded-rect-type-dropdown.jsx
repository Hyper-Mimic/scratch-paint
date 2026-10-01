import bindAll from 'lodash.bindall';
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import {defineMessages, injectIntl, intlShape} from 'react-intl';

import Button from '../button/button.jsx';
import CornerRadiusInput from './corner-radius-input.jsx';
import Dropdown from '../dropdown/dropdown.jsx';
import InputGroup from '../input-group/input-group.jsx';
import Input from '../forms/input.jsx';
import Label from '../forms/label.jsx';
import LiveInputHOC from '../forms/live-input-hoc.jsx';

import styles from './rounded-rect-type-dropdown.css';

const LiveInput = LiveInputHOC(Input);

const UNIFORM = 'uniform';
const SEPARATED = 'separated';

const DEFAULT_RADIUS = 20;
const MIN_RADIUS = 0;
const MAX_RADIUS = 200;

const messages = defineMessages({
    uniform: {
        id: 'paint.roundedRect.uniform',
        defaultMessage: 'Uniform',
        description: 'Option to give every corner of a rounded rectangle the same radius'
    },
    separated: {
        id: 'paint.roundedRect.fourCorners',
        defaultMessage: 'Separated',
        description: 'Option to give each corner of a rounded rectangle its own radius'
    },
    radius: {
        id: 'paint.roundedRect.radius',
        defaultMessage: 'Radius',
        description: 'Label for the input that sets the corner radius of a rounded rectangle'
    },
    topLeft: {
        id: 'paint.roundedRect.topLeft',
        defaultMessage: 'top-left',
        description: 'Tooltip for the input that sets the top-left corner radius of a rounded rectangle'
    },
    topRight: {
        id: 'paint.roundedRect.topRight',
        defaultMessage: 'top-right',
        description: 'Tooltip for the input that sets the top-right corner radius of a rounded rectangle'
    },
    bottomRight: {
        id: 'paint.roundedRect.bottomRight',
        defaultMessage: 'bottom-right',
        description: 'Tooltip for the input that sets the bottom-right corner radius of a rounded rectangle'
    },
    bottomLeft: {
        id: 'paint.roundedRect.bottomLeft',
        defaultMessage: 'bottom-left',
        description: 'Tooltip for the input that sets the bottom-left corner radius of a rounded rectangle'
    }
});

// The four corner inputs are labelled with arrows pointing at the corner they control. That keeps
// them readable at a glance and compact enough to fit in the toolbar in every language.
const CORNERS = [
    {key: 'tl', label: messages.topLeft, arrow: '\u2196'},
    {key: 'tr', label: messages.topRight, arrow: '\u2197'},
    {key: 'br', label: messages.bottomRight, arrow: '\u2198'},
    {key: 'bl', label: messages.bottomLeft, arrow: '\u2199'}
];

// Radii arrive from two places: the inputs here, and a rounded rectangle that was just selected
// again (the tool reads its radii back out of the shape). Only a floor is applied, because the
// real ceiling is half of the shape's shorter side, which only the tool knows: clamping to the
// input's own maximum here would show a radius the shape does not have and the next edit would
// then apply it. Two decimals so a scaled shape's radius (30.25, say) round-trips unchanged.
const normalizeRadius = radius => {
    const value = Number(radius);
    if (!Number.isFinite(value)) return MIN_RADIUS;
    return Math.max(MIN_RADIUS, Math.round(value * 100) / 100);
};

const normalizeRadii = radii => radii.map(normalizeRadius);

const hasCornerRadii = radii => Array.isArray(radii) && radii.length === 4;

class RoundedRectParams extends React.Component {
    constructor (props) {
        super(props);
        this.state = this.getStateFromRadii(props.cornerRadii);
        // One handler per menu entry, created once here rather than on every render: the lint
        // rules do not allow functions to be created inside JSX attributes.
        this.handleUniformModeSelect = () => this.handleModeSelect(UNIFORM);
        this.handleSeparatedModeSelect = () => this.handleModeSelect(SEPARATED);
        bindAll(this, [
            'handleModeSelect',
            'handleUniformRadiusChange',
            'handleCornerRadiusChange',
            'handleDropdownRef'
        ]);
    }
    componentWillReceiveProps (nextProps) {
        // The radii live in the paint editor's state, so the panel has to follow along if they
        // change somewhere else, and to keep its values while the toolbar re-renders.
        if (nextProps.cornerRadii !== this.props.cornerRadii && hasCornerRadii(nextProps.cornerRadii)) {
            const cornerRadii = normalizeRadii(nextProps.cornerRadii);
            if (cornerRadii.some((radius, index) => radius !== this.state.cornerRadii[index])) {
                this.setState(this.getStateFromRadii(cornerRadii));
            }
        }
    }
    getStateFromRadii (radii) {
        const cornerRadii = hasCornerRadii(radii) ?
            normalizeRadii(radii) :
            [DEFAULT_RADIUS, DEFAULT_RADIUS, DEFAULT_RADIUS, DEFAULT_RADIUS];
        const isUniform = cornerRadii.every(radius => radius === cornerRadii[0]);
        return {
            roundMode: isUniform ? UNIFORM : SEPARATED,
            cornerRadii,
            uniformRadius: cornerRadii[0]
        };
    }
    handleDropdownRef (dropdown) {
        this.dropdown = dropdown;
    }
    notifyRadiusChange (radii) {
        const cornerRadii = normalizeRadii(radii);
        this.setState({cornerRadii});
        this.props.onCornerRadiiChange(cornerRadii);
    }
    handleModeSelect (mode) {
        // Choosing an entry closes the menu, like the other dropdowns in the editor.
        if (this.dropdown && this.dropdown.isOpen()) {
            this.dropdown.handleClosePopover();
        }
        if (mode === this.state.roundMode) return;
        const {cornerRadii, uniformRadius} = this.state;
        this.setState({roundMode: mode});
        this.notifyRadiusChange(mode === UNIFORM ?
            [uniformRadius, uniformRadius, uniformRadius, uniformRadius] :
            cornerRadii);
    }
    handleUniformRadiusChange (radius) {
        const value = normalizeRadius(radius);
        this.setState({uniformRadius: value});
        this.notifyRadiusChange([value, value, value, value]);
    }
    handleCornerRadiusChange (index, radius) {
        const cornerRadii = this.state.cornerRadii.slice();
        cornerRadii[index] = normalizeRadius(radius);
        this.notifyRadiusChange(cornerRadii);
    }
    render () {
        const {intl} = this.props;
        const {roundMode, uniformRadius, cornerRadii} = this.state;

        const dropdownContent = (
            <InputGroup className={styles.menuGroup}>
                <Button
                    className={classNames(styles.menuItem, {
                        [styles.menuItemSelected]: roundMode === UNIFORM
                    })}
                    onClick={this.handleUniformModeSelect}
                >
                    {intl.formatMessage(messages.uniform)}
                </Button>
                <Button
                    className={classNames(styles.menuItem, {
                        [styles.menuItemSelected]: roundMode === SEPARATED
                    })}
                    onClick={this.handleSeparatedModeSelect}
                >
                    {intl.formatMessage(messages.separated)}
                </Button>
            </InputGroup>
        );

        return (
            <div className={styles.roundedRectParams}>
                <Dropdown
                    ref={this.handleDropdownRef}
                    className={styles.modeDropdown}
                    enterExitTransitionDurationMs={160}
                    popoverContent={dropdownContent}
                    tipSize={0.01}
                >
                    <span className={styles.currentModeLabel}>
                        {intl.formatMessage(roundMode === UNIFORM ? messages.uniform : messages.separated)}
                    </span>
                </Dropdown>

                {roundMode === UNIFORM ? (
                    <InputGroup className={styles.radiusInput}>
                        <Label text={intl.formatMessage(messages.radius)}>
                            <LiveInput
                                range
                                small
                                type="number"
                                min={MIN_RADIUS}
                                max={MAX_RADIUS}
                                value={uniformRadius}
                                onSubmit={this.handleUniformRadiusChange}
                            />
                        </Label>
                    </InputGroup>
                ) : (
                    <div className={styles.cornerInputs}>
                        {CORNERS.map((corner, index) => (
                            <CornerRadiusInput
                                arrow={corner.arrow}
                                index={index}
                                key={corner.key}
                                title={intl.formatMessage(corner.label)}
                                value={cornerRadii[index]}
                                onChange={this.handleCornerRadiusChange}
                            />
                        ))}
                    </div>
                )}
            </div>
        );
    }
}

RoundedRectParams.propTypes = {
    cornerRadii: PropTypes.arrayOf(PropTypes.number),
    intl: intlShape,
    onCornerRadiiChange: PropTypes.func.isRequired
};

export default injectIntl(RoundedRectParams);
