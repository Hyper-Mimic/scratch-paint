import PropTypes from 'prop-types';
import React from 'react';

const ICONS = {
    eye: {
        box: '0 0 24 24',
        stroke: 1.75,
        content: (
            <React.Fragment>
                <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                <circle
                    cx="12"
                    cy="12"
                    r="3"
                />
            </React.Fragment>
        )
    },
    eyeOff: {
        box: '0 0 24 24',
        stroke: 1.75,
        content: (
            <React.Fragment>
                <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
                <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                <path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                <path d="m2 2 20 20" />
            </React.Fragment>
        )
    },
    lock: {
        box: '0 0 24 24',
        stroke: 1.75,
        content: (
            <React.Fragment>
                <rect
                    x="3"
                    y="11"
                    width="18"
                    height="11"
                    rx="2"
                    ry="2"
                />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </React.Fragment>
        )
    },
    lockOpen: {
        box: '0 0 24 24',
        stroke: 1.75,
        content: (
            <React.Fragment>
                <rect
                    x="3"
                    y="11"
                    width="18"
                    height="11"
                    rx="2"
                    ry="2"
                />
                <path d="M7 11V7a5 5 0 0 1 9.9-1" />
            </React.Fragment>
        )
    },
    center: {
        box: '0 0 24 24',
        stroke: 1.75,
        content: (
            <React.Fragment>
                <circle
                    cx="12"
                    cy="12"
                    r="6.5"
                />
                <circle
                    cx="12"
                    cy="12"
                    r="1.5"
                />
                <path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22" />
            </React.Fragment>
        )
    },
    caret: {
        box: '0 0 10 10',
        stroke: 1.4,
        content: <path d="M3.5 2l3 3-3 3" />
    },
    orderForward: {
        box: '0 0 16 16',
        stroke: 1.5,
        content: <path d="M8 13.2V4.4M4.4 8L8 4.4L11.6 8" />
    },
    orderBackward: {
        box: '0 0 16 16',
        stroke: 1.5,
        content: <path d="M8 2.8v8.8M4.4 8L8 11.6L11.6 8" />
    },
    orderFront: {
        box: '0 0 16 16',
        stroke: 1.5,
        content: <path d="M3 2.6h10M8 13.4V6M4.4 9.4L8 5.8L11.6 9.4" />
    },
    orderBack: {
        box: '0 0 16 16',
        stroke: 1.5,
        content: <path d="M3 13.4h10M8 2.6V10M4.4 6.6L8 10.2L11.6 6.6" />
    }
};

const LayerIcon = ({type, size}) => {
    const icon = ICONS[type];
    if (!icon) return null;
    return (
        <svg
            aria-hidden="true"
            fill="none"
            height={size}
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={icon.stroke}
            viewBox={icon.box}
            width={size}
        >
            {icon.content}
        </svg>
    );
};

LayerIcon.propTypes = {
    size: PropTypes.number,
    type: PropTypes.oneOf([
        'eye',
        'eyeOff',
        'lock',
        'lockOpen',
        'center',
        'caret',
        'orderForward',
        'orderBackward',
        'orderFront',
        'orderBack'
    ]).isRequired
};

LayerIcon.defaultProps = {
    size: 14
};

export default LayerIcon;
