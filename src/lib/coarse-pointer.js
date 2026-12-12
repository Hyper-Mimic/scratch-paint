/**
 * Detect a touch-first device without assuming that every browser supports matchMedia.
 * maxTouchPoints covers hybrids whose primary pointer is a mouse but which also have a touchscreen.
 * @return {boolean} True when touch controls should get enlarged hit targets
 */
const isCoarsePointer = () => {
    if (typeof window === 'undefined') return false;
    const coarseMedia = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
    return Boolean(coarseMedia || maxTouchPoints > 0);
};

export {
    isCoarsePointer
};
