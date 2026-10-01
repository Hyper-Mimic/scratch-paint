import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';

import Input from '../forms/input.jsx';
import InputGroup from '../input-group/input-group.jsx';
import Label from '../forms/label.jsx';
import LiveInputHOC from '../forms/live-input-hoc.jsx';

import styles from './rounded-rect-type-dropdown.css';

const LiveInput = LiveInputHOC(Input);

const MIN_RADIUS = 0;
const MAX_RADIUS = 200;

/**
 * Radius input for a single corner of a rounded rectangle. It exists as its own component so the
 * input can be given a bound handler instead of one created inline for every corner.
 */
class CornerRadiusInput extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, ['handleChange']);
    }
    handleChange (radius) {
        this.props.onChange(this.props.index, radius);
    }
    render () {
        return (
            <InputGroup className={styles.cornerInput}>
                <Label text={this.props.arrow}>
                    <LiveInput
                        range
                        small
                        type="number"
                        min={MIN_RADIUS}
                        max={MAX_RADIUS}
                        title={this.props.title}
                        value={this.props.value}
                        onSubmit={this.handleChange}
                    />
                </Label>
            </InputGroup>
        );
    }
}

CornerRadiusInput.propTypes = {
    arrow: PropTypes.string.isRequired,
    index: PropTypes.number.isRequired,
    onChange: PropTypes.func.isRequired,
    title: PropTypes.string,
    value: PropTypes.number.isRequired
};

export default CornerRadiusInput;
