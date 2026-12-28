/** Arches, path smoothing and cross-section frames behind the lofts. */

/** Wall-local point `(x, y, z)` in meters. */
export type Point = readonly [x: number, y: number, z: number];
/** Wall-plane point `(x, y)` in meters. */
export type Point2 = readonly [x: number, y: number];
/** Constant, or a function of a position such as the path share `t` or the wall position `x`. */
export type Profile = number | ((position: number) => number);

/** Arch between two springing points at height `y0`, in meters. */
export interface ArchSpan {
	readonly x0: number;
	readonly x1: number;
	readonly y0: number;
	readonly rise: number;
}

/** Lengths below this count as zero, in meters. */
const MIN_LENGTH = 1e-6;
/** Deviation from a straight line that still shows, in meters. */
const MIN_BEND = 0.004;
/** Smallest `1 + cos` of a turn; sharper corners are beveled instead of running to a spike. */
const MIN_MITRE = 0.5;
/** Newton steps that solve the catenary far below a millimeter. */
const CATENARY_STEPS = 24;
/** Cross-section axis of members that run straight out of the wall. */
const SIDEWAYS: Point = [-1, 0, 0];

/** Samples a function at `count + 1` evenly spaced positions from 0 to 1. */
export function trace<Item>(count: number, place: (t: number) => Item): Item[] {
	const items: Item[] = [];
	for (let i = 0; i <= count; i++) items.push(place(i / count));
	return items;
}

/** Closed counterclockwise ring of `sides + 1` points; the seam sits at -90°, toward the wall. */
export function ring<Item>(sides: number, place: (cos: number, sin: number) => Item): Item[] {
	const points: Item[] = [];
	for (let i = 0; i < sides; i++) {
		const angle = (i / sides - 0.25) * Math.PI * 2;
		points.push(place(Math.cos(angle), Math.sin(angle)));
	}
	points.push(points[0]);
	return points;
}

/** Evaluates a constant or varying profile. */
export function at(profile: Profile, position: number): number {
	return typeof profile === 'number' ? profile : profile(position);
}

/** Parabolic arch from the left to the right springing point. */
export function parabola(span: ArchSpan, count: number): Point2[] {
	return archOf(span, count, (side) => 1 - side * side);
}

/** Inverted catenary, the pure compression line of an evenly loaded arch. */
export function catenary(span: ArchSpan, count: number): Point2[] {
	const { x0, x1, rise } = span;
	const slack = catenarySlack((2 * rise) / (x1 - x0));
	const crown = Math.cosh(slack);
	return archOf(span, count, (side) => (crown - Math.cosh(slack * side)) / (crown - 1));
}

/** Rounds corners by cutting them `iterations` times; open paths keep both ends. */
export function chaikinSmooth(path: readonly Point[], iterations: number): Point[] {
	let points = [...path];
	const isLoop = isClosed(path);
	for (let i = 0; i < iterations; i++) {
		const cut = points
			.slice(1)
			.flatMap((next, j) => [mix(points[j], next, 0.25), mix(points[j], next, 0.75)]);
		points = isLoop ? [...cut, cut[0]] : [points[0], ...cut.slice(1, -1), path[path.length - 1]];
	}
	return points;
}

/** Whether a path returns to its first point. */
export function isClosed(path: readonly Point[]): boolean {
	if (path.length < 4) return false;
	const [x, y, z] = subtract(path[path.length - 1], path[0]);
	return Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < MIN_LENGTH;
}

/** Drops points on straight stretches, which need no cross-sections of their own. */
export function mergeStraight(path: readonly Point[]): readonly Point[] {
	const kept = [path[0]];
	for (let i = 1; i + 1 < path.length; i++) {
		const from = kept[kept.length - 1];
		const direction = unit(subtract(path[i + 1], from));
		if (lengthOf(cross(direction, subtract(path[i], from))) > MIN_BEND) kept.push(path[i]);
	}
	kept.push(path[path.length - 1]);
	return kept;
}

/**
 * Closed cross-sections of a round member. The frame travels along the path without spinning, so
 * tubes never twist; closed planar paths join without a notch.
 */
export function tubeRings(path: readonly Point[], radius: Profile, sides: number): Point[][] {
	const isLoop = isClosed(path);
	const last = path.length - 1;
	const rings: Point[][] = [];
	let across = unit(cross([0, 0, 1], subtract(path[1], path[0])), SIDEWAYS);
	for (let i = 0; i <= last; i++) {
		const along = tangent(path, i, isLoop);
		across = unit(cross(cross(along, across), along), SIDEWAYS);
		const outward = cross(along, across);
		const size = at(radius, i / last);
		rings.push(ring(sides, (cos, sin) => offset(path[i], across, cos * size, outward, sin * size)));
	}
	if (isLoop) rings[last] = rings[0];
	return rings;
}

/**
 * Left-hand mitre vector of a planar path at point `i`. Its length keeps parallel offsets at an
 * even distance around corners, so frames stay equally wide.
 */
export function pathNormal(path: readonly Point2[], i: number, isLoop: boolean): Point2 {
	const last = path.length - 1;
	const isSeam = isLoop && (i === 0 || i === last);
	const before = i > 0 || isLoop ? leftOf(path, isSeam ? last - 1 : i - 1) : leftOf(path, 0);
	const after = i < last || isLoop ? leftOf(path, isSeam ? 0 : i) : before;
	const scale = Math.max(MIN_MITRE, 1 + before[0] * after[0] + before[1] * after[1]);
	return [(before[0] + after[0]) / scale, (before[1] + after[1]) / scale];
}

/** Places an arch whose height share is `shape(side)` for `side` in `[-1, 1]`. */
function archOf(span: ArchSpan, count: number, shape: (side: number) => number): Point2[] {
	const { x0, x1, y0, rise } = span;
	return trace(count, (t) => [x0 + (x1 - x0) * t, y0 + rise * shape(2 * t - 1)]);
}

/** Solves `(cosh(k) - 1) / k = ratio` for the ratio of rise to half span. */
function catenarySlack(ratio: number): number {
	let slack = Math.min(2 * ratio, 2 + Math.log(1 + ratio) * 2);
	for (let i = 0; i < CATENARY_STEPS; i++) {
		const error = Math.cosh(slack) - 1 - ratio * slack;
		slack = Math.max(MIN_LENGTH, slack - error / (Math.sinh(slack) - ratio));
	}
	return slack;
}

/** Unit direction of a path at point `i`, halfway between both segments. */
function tangent(path: readonly Point[], i: number, isLoop: boolean): Point {
	const last = path.length - 1;
	const segment = (j: number) => unit(subtract(path[j + 1], path[j]));
	const isSeam = isLoop && (i === 0 || i === last);
	const before = segment(isSeam ? last - 1 : Math.max(i - 1, 0));
	const after = segment(isSeam ? 0 : Math.min(i, last - 1));
	return unit([before[0] + after[0], before[1] + after[1], before[2] + after[2]], after);
}

/** Unit left-hand normal of the path segment that starts at point `i`. */
function leftOf(path: readonly Point2[], i: number): Point2 {
	const x = path[i + 1][0] - path[i][0];
	const y = path[i + 1][1] - path[i][1];
	const length = Math.sqrt(x * x + y * y) || 1;
	return [-y / length, x / length];
}

function offset(center: Point, a: Point, sizeA: number, b: Point, sizeB: number): Point {
	return [
		center[0] + a[0] * sizeA + b[0] * sizeB,
		center[1] + a[1] * sizeA + b[1] * sizeB,
		center[2] + a[2] * sizeA + b[2] * sizeB
	];
}

function mix(a: Point, b: Point, t: number): Point {
	return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function subtract(a: Point, b: Point): Point {
	return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Point, b: Point): Point {
	return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** Much faster than `Math.hypot`, which guards against overflow that cannot occur here. */
function lengthOf(vector: Point): number {
	return Math.sqrt(vector[0] * vector[0] + vector[1] * vector[1] + vector[2] * vector[2]);
}

/** Unit vector, or `fallback` for a vanishing one. */
function unit(vector: Point, fallback: Point = [0, 0, 0]): Point {
	const length = lengthOf(vector);
	if (length < MIN_LENGTH) return fallback;
	return [vector[0] / length, vector[1] / length, vector[2] / length];
}
