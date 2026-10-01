/* Temporary verification harness for src/helper/tools/rounded-rect-tool.js.
 *
 * It pulls the geometry helpers and the drag-modifier helper straight out of the real source
 * files and runs them against a minimal paper.js shim (Point / Size / Rectangle / Segment are all
 * that is needed), so the maths is verified without a browser or a canvas build.
 *
 * Run: node test/verify-rounded-rect-geometry.cjs
 */

const fs = require('fs');
const path = require('path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const toolSrc = read('src/helper/tools/rounded-rect-tool.js');
const mathSrc = read('src/helper/math.js');

// Pull out a function/method including its balanced braces.
const extractBlock = (src, startMarker) => {
    const start = src.indexOf(startMarker);
    if (start === -1) throw new Error(`marker not found: ${startMarker}`);
    const open = src.indexOf('{', start);
    let depth = 0;
    for (let i = open; i < src.length; i++) {
        if (src[i] === '{') depth++;
        else if (src[i] === '}' && --depth === 0) return src.slice(start, i + 1);
    }
    throw new Error(`unbalanced braces after ${startMarker}`);
};

class Point {
    constructor (x = 0, y = 0) {
        this.x = x;
        this.y = y;
    }
    get length () {
        return Math.hypot(this.x, this.y);
    }
    add (other) {
        return new Point(this.x + other.x, this.y + other.y);
    }
    subtract (other) {
        return new Point(this.x - other.x, this.y - other.y);
    }
    multiply (factor) {
        return new Point(this.x * factor, this.y * factor);
    }
    normalize () {
        const length = this.length;
        return length === 0 ? new Point(0, 0) : new Point(this.x / length, this.y / length);
    }
    clone () {
        return new Point(this.x, this.y);
    }
    abs () {
        return new Point(Math.abs(this.x), Math.abs(this.y));
    }
}
class Size {
    constructor (width = 0, height = 0) {
        this.width = width;
        this.height = height;
    }
    abs () {
        return new Size(Math.abs(this.width), Math.abs(this.height));
    }
}
// Mirrors paper.js: constructing from two points keeps the sign of the drag.
class Rectangle {
    constructor (from, to) {
        this.x = from.x;
        this.y = from.y;
        this.width = to.x - from.x;
        this.height = to.y - from.y;
    }
    get size () {
        return new Size(this.width, this.height);
    }
    set size (value) {
        // paper.js accepts both a Size and a Point here.
        this.width = value.width === undefined ? value.x : value.width;
        this.height = value.height === undefined ? value.y : value.height;
    }
    get position () {
        return new Point(this.x + (this.width / 2), this.y + (this.height / 2));
    }
    set position (point) {
        this.x = point.x - (this.width / 2);
        this.y = point.y - (this.height / 2);
    }
}
class Segment {
    constructor (point, handleIn, handleOut) {
        this.point = point;
        this.handleIn = handleIn || new Point(0, 0);
        this.handleOut = handleOut || new Point(0, 0);
    }
}
const paper = {Point, Size, Rectangle, Segment};

const geometrySrc = toolSrc.slice(
    toolSrc.indexOf('const ARC_HANDLE_RATIO'),
    toolSrc.indexOf('class RoundedRectTool')
);
const helpers = new Function('paper', // eslint-disable-line no-new-func
    `${geometrySrc}
     ${extractBlock(mathSrc, 'const getSquareDimensions = function')};
     return {createRoundedRectangleSegments, applyRadiiToPath, readRoundedRectangle, clampRadiusTo,
         getMaxRadius, radiiDiffer, rectToCorners, getSquareDimensions};`)(paper);

const getDraggedRect = new Function('paper', 'getSquareDimensions', // eslint-disable-line no-new-func
    `return function ${extractBlock(toolSrc, 'getDraggedRect (event)')};`)(paper, helpers.getSquareDimensions);

let failures = 0;
const check = (name, actual, expected, epsilon = 1e-9) => {
    const ok = typeof expected === 'number' ?
        Math.abs(actual - expected) <= epsilon :
        actual === expected;
    if (!ok) failures++;
    const show = value => (typeof value === 'number' ? value.toFixed(9) : value);
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  (got ${show(actual)}${ok ? '' : `, expected ${show(expected)}`})`);
};

const KAPPA = 0.5522847498307936;
const rect = (x, y, width, height) => new Rectangle(new Point(x, y), new Point(x + width, y + height));
const points = list => list.map(point => `${round(point.x)},${round(point.y)}`).join(' | ');
const round = value => Math.round(value * 1e9) / 1e9;
const buildPath = (rectangle, radii) => {
    // A stand-in for a paper.Path: the helpers only touch `segments` and `data`.
    const item = {data: {}, segments: []};
    helpers.applyRadiiToPath(item, helpers.rectToCorners(rectangle), radii);
    return item;
};

// Signed area of the shape built from the segments, sampled along each (cubic) edge.
const sampledArea = segments => {
    const sampled = [];
    const steps = 400;
    for (let i = 0; i < segments.length; i++) {
        const from = segments[i];
        const to = segments[(i + 1) % segments.length];
        const c1 = from.point.add(from.handleOut);
        const c2 = to.point.add(to.handleIn);
        const curved = from.handleOut.x || from.handleOut.y || to.handleIn.x || to.handleIn.y;
        sampled.push([from.point.x, from.point.y]);
        if (!curved) continue;
        for (let s = 1; s < steps; s++) {
            const t = s / steps;
            const u = 1 - t;
            sampled.push([
                (u * u * u * from.point.x) + (3 * u * u * t * c1.x) + (3 * u * t * t * c2.x) + (t * t * t * to.point.x),
                (u * u * u * from.point.y) + (3 * u * u * t * c1.y) + (3 * u * t * t * c2.y) + (t * t * t * to.point.y)
            ]);
        }
    }
    let sum = 0;
    for (let i = 0; i < sampled.length; i++) {
        const [x1, y1] = sampled[i];
        const [x2, y2] = sampled[(i + 1) % sampled.length];
        sum += (x1 * y2) - (x2 * y1);
    }
    return sum / 2;
};
// Exact area of the ideal rounded rectangle. The shape we build approximates each quarter circle
// with a cubic, which stays within about 0.00022 * r^2 per corner of it, hence the tolerance.
const expectedArea = (width, height, radii) =>
    (width * height) - radii.reduce((sum, r) => sum + ((1 - (Math.PI / 4)) * r * r), 0);
const areaTolerance = radii => Math.max(1e-6, 0.002 * radii.reduce((sum, r) => sum + (r * r), 0));

// An affine transform applied to a shape, which is where paper.js ends up putting moving, scaling
// and rotating a path. Handles are vectors, so they only go through the linear part.
const transformSegments = (segments, matrix) => {
    const applyPoint = point => new Point(
        (matrix.a * point.x) + (matrix.c * point.y) + matrix.tx,
        (matrix.b * point.x) + (matrix.d * point.y) + matrix.ty
    );
    const applyVector = vector => new Point(
        (matrix.a * vector.x) + (matrix.c * vector.y),
        (matrix.b * vector.x) + (matrix.d * vector.y)
    );
    return segments.map(segment => new Segment(
        applyPoint(segment.point),
        applyVector(segment.handleIn),
        applyVector(segment.handleOut)
    ));
};

console.log('--- uniform radius: 100x100 at (10,20), r = 20 ---');
{
    const segments = buildPath(rect(10, 20, 100, 100), [20, 20, 20, 20]).segments;
    const h = 20 * KAPPA; // arc handle length
    // Clockwise from the top edge. `out`/`in` are the handle vectors expected from the geometry:
    // handles always point along the tangent, so a wrong sign shows up here immediately.
    const expected = [
        {point: [30, 20], handleIn: [-h, 0], handleOut: [0, 0]},
        {point: [90, 20], handleIn: [0, 0], handleOut: [h, 0]},
        {point: [110, 40], handleIn: [0, -h], handleOut: [0, 0]},
        {point: [110, 100], handleIn: [0, 0], handleOut: [0, h]},
        {point: [90, 120], handleIn: [h, 0], handleOut: [0, 0]},
        {point: [30, 120], handleIn: [0, 0], handleOut: [-h, 0]},
        {point: [10, 100], handleIn: [0, h], handleOut: [0, 0]},
        {point: [10, 40], handleIn: [0, 0], handleOut: [0, -h]}
    ];
    check('segment count', segments.length, 8);
    expected.forEach((wanted, i) => {
        const seg = segments[i];
        check(`segment ${i} point`, `${seg.point.x},${seg.point.y}`, `${wanted.point[0]},${wanted.point[1]}`);
        check(`segment ${i} handleIn`, `${seg.handleIn.x},${seg.handleIn.y}`,
            `${wanted.handleIn[0]},${wanted.handleIn[1]}`);
        check(`segment ${i} handleOut`, `${seg.handleOut.x},${seg.handleOut.y}`,
            `${wanted.handleOut[0]},${wanted.handleOut[1]}`);
    });
    check('handle length = r * kappa', segments[1].handleOut.x, h, 1e-12);
    const radii = [20, 20, 20, 20];
    check('area matches analytic value', sampledArea(segments), expectedArea(100, 100, radii), areaTolerance(radii));

    // The kappa approximation passes exactly through the 45 degree point of the arc at t = 0.5.
    const mid = (a, b) => {
        const c1 = a.point.add(a.handleOut);
        const c2 = b.point.add(b.handleIn);
        const f = (p0, p1, p2, p3) => (p0 / 8) + (3 * p1 / 8) + (3 * p2 / 8) + (p3 / 8);
        return new Point(f(a.point.x, c1.x, c2.x, b.point.x), f(a.point.y, c1.y, c2.y, b.point.y));
    };
    const tr = mid(segments[1], segments[2]);
    check('top-right arc midpoint x', tr.x, 90 + (20 * Math.SQRT1_2), 1e-12);
    check('top-right arc midpoint y', tr.y, 40 - (20 * Math.SQRT1_2), 1e-12);
    const tl = mid(segments[7], segments[0]);
    check('top-left arc midpoint x', tl.x, 30 - (20 * Math.SQRT1_2), 1e-12);
    check('top-left arc midpoint y', tl.y, 40 - (20 * Math.SQRT1_2), 1e-12);
}

console.log('\n--- square corners (r = 0) ---');
{
    const segments = buildPath(rect(0, 0, 100, 50), [0, 0, 0, 0]).segments;
    check('segment count', segments.length, 4);
    check('no handles at all', segments.every(seg =>
        seg.handleIn.x === 0 && seg.handleIn.y === 0 && seg.handleOut.x === 0 && seg.handleOut.y === 0), true);
    check('corners', segments.map(seg => `${seg.point.x},${seg.point.y}`).join(' | '), '0,0 | 100,0 | 100,50 | 0,50');
    check('area', sampledArea(segments), 5000, 1e-6);  // exact: no curves at all
}

console.log('\n--- radius clamped to half of the short side ---');
{
    const segments = buildPath(rect(0, 0, 100, 100), [500, 0, 0, 0]).segments;
    check('segment count (one arc)', segments.length, 5);
    check('clamped handle length', segments[0].handleIn.x, -50 * KAPPA, 1e-12);
    check('area', sampledArea(segments), expectedArea(100, 100, [50, 0, 0, 0]), areaTolerance([50, 0, 0, 0]));
}

console.log('\n--- four independent radii ---');
{
    const radii = [0, 20, 0, 25]; // 25 is half of the 50 unit short side, so nothing is clamped
    const segments = buildPath(rect(0, 0, 100, 50), radii).segments;
    check('segment count', segments.length, 6);
    check('top-right arc handle length', segments[1].handleOut.x, 20 * KAPPA, 1e-12);
    check('bottom-left arc leaves the bottom edge', segments[4].handleOut.x, -25 * KAPPA, 1e-12);
    check('bottom-left arc rejoins the left edge', segments[5].handleIn.y, 25 * KAPPA, 1e-12);
    check('area', sampledArea(segments), expectedArea(100, 50, radii), areaTolerance(radii));

    const oversize = buildPath(rect(0, 0, 100, 50), [0, 20, 0, 40]).segments;
    check('oversize radius clamped to half the short side', oversize[5].handleIn.y, 25 * KAPPA, 1e-12);
    check('clamped corner keeps the right size', oversize[4].point.x, 25);
}

console.log('\n--- stadium: radius clamped by the shorter side ---');
{
    const radii = [200, 200, 200, 200];
    const segments = buildPath(rect(0, 0, 100, 40), radii).segments;
    check('area', sampledArea(segments), expectedArea(100, 40, [20, 20, 20, 20]), areaTolerance([20, 20, 20, 20]));
}

console.log('\n--- degenerate and negative input ---');
{
    check('clampRadiusTo floors at 0', helpers.clampRadiusTo(-5, 50), 0);
    check('clampRadiusTo caps at the maximum', helpers.clampRadiusTo(90, 20), 20);
    check('clampRadiusTo rejects NaN', helpers.clampRadiusTo(NaN, 20), 0);
    const segments = buildPath(rect(0, 0, 1, 1), [20, 20, 20, 20]).segments;
    check('tiny rect still closes', segments.length, 8);
    const tinyRadii = [0.5, 0.5, 0.5, 0.5];
    check('tiny rect area', sampledArea(segments), expectedArea(1, 1, tinyRadii), areaTolerance(tinyRadii));
}

console.log('\n--- modifier keys (shift = square, alt = from the centre) ---');
{
    const event = (x, y, modifiers) => ({downPoint: new Point(50, 50), point: new Point(x, y), modifiers});
    const show = r => `${r.x},${r.y},${r.width}x${r.height}`;
    check('plain drag is normalised', show(getDraggedRect(event(80, 30, {shift: false, alt: false}))), '50,30,30x20');
    check('shift squares from the anchor', show(getDraggedRect(event(80, 30, {shift: true, alt: false}))), '50,20,30x30');
    check('alt draws from the click point', show(getDraggedRect(event(80, 30, {shift: false, alt: true}))), '35,40,30x20');
    check('shift + alt squares around the click', show(getDraggedRect(event(80, 30, {shift: true, alt: true}))), '35,35,30x30');
    check('dragging up-left is normalised', show(getDraggedRect(event(20, 20, {shift: false, alt: false}))), '20,20,30x30');
    check('zero drag stays finite', show(getDraggedRect(event(50, 50, {shift: true, alt: false}))), '50,50,0x0');
}

console.log('\n--- round trip: a freshly drawn shape reads back as it was drawn ---');
{
    const item = buildPath(rect(10, 20, 100, 60), [4, 8, 12, 16]);
    const geometry = helpers.readRoundedRectangle(item);
    check('corner frame survives', points(geometry.corners), '10,20 | 110,20 | 110,80 | 10,80');
    check('radii survive', geometry.radii.map(round).join(','), '4,8,12,16');
    check('round trip is a no-op', sampledArea(helpers.createRoundedRectangleSegments(geometry.corners, geometry.radii)),
        sampledArea(item.segments), 1e-9);
}

console.log('\n--- editing the radius after the fact ---');
{
    const item = buildPath(rect(0, 0, 100, 100), [20, 20, 20, 20]);
    const before = item.segments.map(seg => `${seg.point.x},${seg.point.y}`).join(' | ');
    const geometry = helpers.readRoundedRectangle(item);

    helpers.applyRadiiToPath(item, geometry.corners, [40, 40, 40, 40]);
    const radii = [40, 40, 40, 40];
    check('segment count is unchanged', item.segments.length, 8);
    check('corner points moved out to the new radius', item.segments[0].point.x, 40, 1e-12);
    check('handle length follows the new radius', item.segments[1].handleOut.x, 40 * KAPPA, 1e-12);
    check('area matches the new radius', sampledArea(item.segments), expectedArea(100, 100, radii), areaTolerance(radii));
    check('shape stays where it was', `${item.segments[0].point.y},${item.segments[4].point.y}`, '0,100');
    check('stored radii updated', item.data.cornerRadii.join(','), '40,40,40,40');
    check('geometry actually changed', item.segments.map(seg => `${seg.point.x},${seg.point.y}`).join(' | ') !== before, true);

    // Editing again afterwards has to work off the geometry that is there now.
    helpers.applyRadiiToPath(item, helpers.readRoundedRectangle(item).corners, [5, 5, 5, 5]);
    check('area after a second edit', sampledArea(item.segments), expectedArea(100, 100, [5, 5, 5, 5]), areaTolerance([5, 5, 5, 5]));
    check('radii read back after two edits', helpers.readRoundedRectangle(item).radii.map(round).join(','), '5,5,5,5');
}

console.log('\n--- rounding corners of a shape that was drawn square, and squaring them again ---');
{
    const item = buildPath(rect(0, 0, 120, 80), [0, 0, 0, 0]);
    check('starts as four points', item.segments.length, 4);

    helpers.applyRadiiToPath(item, helpers.readRoundedRectangle(item).corners, [0, 20, 0, 20]);
    check('two arcs added', item.segments.length, 6);
    check('structure remembered', item.data.cornerRadii.join(','), '0,20,0,20');
    check('area', sampledArea(item.segments), expectedArea(120, 80, [0, 20, 0, 20]), areaTolerance([0, 20, 0, 20]));
    check('reads back', helpers.readRoundedRectangle(item).radii.join(','), '0,20,0,20');

    helpers.applyRadiiToPath(item, helpers.readRoundedRectangle(item).corners, [0, 0, 0, 0]);
    check('arcs removed', item.segments.length, 4);
    check('back to square corners', item.segments.every(seg => seg.handleIn.x === 0 && seg.handleOut.x === 0), true);
    check('area back to the full rectangle', sampledArea(item.segments), 9600, 1e-6);
}

console.log('\n--- re-rounding a shape that has been moved, scaled and rotated ---');
{
    const base = buildPath(rect(0, 0, 120, 80), [20, 20, 20, 20]);
    const rotate = 35 * (Math.PI / 180);
    const scale = 2.5; // uniform, so the radii keep their meaning
    const matrix = {
        a: scale * Math.cos(rotate),
        b: scale * Math.sin(rotate),
        c: -scale * Math.sin(rotate),
        d: scale * Math.cos(rotate),
        tx: 40,
        ty: -25
    };
    const applyToPoint = point => new Point(
        (matrix.a * point.x) + (matrix.c * point.y) + matrix.tx,
        (matrix.b * point.x) + (matrix.d * point.y) + matrix.ty
    );
    const item = {
        data: {cornerRadii: base.data.cornerRadii.slice()},
        segments: transformSegments(base.segments, matrix)
    };

    const geometry = helpers.readRoundedRectangle(item);
    const wanted = helpers.rectToCorners(rect(0, 0, 120, 80)).map(applyToPoint);
    check('corner frame follows the transform', points(geometry.corners), points(wanted));
    check('radii scale with the shape', geometry.radii.map(round).join(','), '50,50,50,50');
    check('max radius follows the transform', helpers.getMaxRadius(geometry.corners), 100);

    helpers.applyRadiiToPath(item, geometry.corners, [20, 20, 20, 20]);
    const after = helpers.readRoundedRectangle(item);
    check('new corners land on the same frame', points(after.corners), points(wanted));
    check('new corner points sit one radius away along the (rotated) edges', after.radii.map(round).join(','), '20,20,20,20');
    check('rebuilt shape is still closed and 8 segments', item.segments.length, 8);

    // Every arc end has to sit exactly `radius` away from its corner, measured along the edge it
    // lands on; that is what makes the corner geometry frame independent.
    const onEdge = [0, 2, 4, 6].every(index => {
        const corner = after.corners[index / 2];
        return Math.abs(item.segments[index].point.subtract(corner).length - 20) < 1e-9;
    });
    check('corner points sit one radius from their corner', onEdge, true);
}

console.log('\n--- a non-uniform stretch is detected as such (radii stop matching) ---');
{
    const base = buildPath(rect(0, 0, 120, 80), [20, 20, 20, 20]);
    const matrix = {a: 3, b: 0, c: 0, d: 0.5, tx: 0, ty: 0};
    const item = {
        data: {cornerRadii: base.data.cornerRadii.slice()},
        segments: transformSegments(base.segments, matrix)
    };
    const geometry = helpers.readRoundedRectangle(item);
    check('corner frame still recovered', points(geometry.corners), points(helpers.rectToCorners(rect(0, 0, 120, 80))
        .map(point => new Point(point.x * 3, point.y * 0.5))));
    check('corners disagree about the radius', geometry.radii.map(round).join(',') === '20,20,20,20', false);
}

console.log('\n--- clamping when the radius is changed on an existing shape ---');
{
    const item = buildPath(rect(0, 0, 100, 40), [20, 20, 20, 20]);
    check('max radius is half the short side', helpers.getMaxRadius(helpers.readRoundedRectangle(item).corners), 20);
    helpers.applyRadiiToPath(item, helpers.readRoundedRectangle(item).corners, [100, 100, 100, 100]);
    check('clamped on the way in', item.data.cornerRadii.join(','), '20,20,20,20');
    check('area unchanged', sampledArea(item.segments), expectedArea(100, 40, [20, 20, 20, 20]), areaTolerance([20, 20, 20, 20]));
}

console.log('\n--- what counts as an edit ---');
{
    const maxRadius = 50;
    check('identical', helpers.radiiDiffer([20, 20, 20, 20], [20, 20, 20, 20], maxRadius), false);
    check('within display precision', helpers.radiiDiffer([20, 20, 20, 20], [20.004, 20, 20, 20], maxRadius), false);
    check('a real change', helpers.radiiDiffer([20, 20, 20, 20], [20.05, 20, 20, 20], maxRadius), true);
    check('one corner at a time', helpers.radiiDiffer([20, 20, 20, 20], [20, 20, 20, 8], maxRadius), true);
    check('a request beyond the shape clamps to no change', helpers.radiiDiffer([50, 50, 50, 50], [500, 500, 500, 500], maxRadius), false);
    check('unclamped shape against a clamped request', helpers.radiiDiffer([20, 20, 20, 20], [500, 500, 500, 500], maxRadius), true);
    // The rule behind not reporting a just-drawn shape's radii back to the toolbar: it already
    // sits at the toolbar's radius as far as its size allows, so there is nothing to report.
    check('a shape drawn too small for the radius still agrees with it',
        helpers.radiiDiffer([15, 15, 15, 15], [20, 20, 20, 20], 15), false);
    check('an older shape with other radii does not agree',
        helpers.radiiDiffer([8, 8, 8, 8], [20, 20, 20, 20], 50), true);
}

console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
