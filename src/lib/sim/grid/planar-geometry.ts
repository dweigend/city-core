/** Planar predicates and interpolation in the grid's horizontal plane. */

/** Horizontal coordinates in meters, ordered X then Z. */
export type Point = readonly [x: number, z: number];
export type Edge = readonly [start: Point, end: Point];
export type Ring = readonly Point[];
export type Shape = readonly Ring[];

export interface Bounds {
	readonly min: Point;
	readonly max: Point;
}

export const tolerance = 1e-8;

/** Fraction of a segment at its halfway point. */
const HALFWAY = 0.5;

/** Returns the displacement from the origin to the point. */
export function subtract(point: Point, origin: Point): Point {
	return [point[0] - origin[0], point[1] - origin[1]];
}

/** Normalizes a displacement without inventing a heading at zero length. */
export function unit([x, z]: Point): Point {
	const scale = Math.hypot(x, z) || 1;
	return [x / scale, z / scale];
}

/** Points along a segment from its first endpoint to its last. */
export function direction(start: Point, end: Point): Point {
	return unit(subtract(end, start));
}

/** Points into the cell on the left of an oriented half-edge. */
export function normal(start: Point, end: Point): Point {
	const [x, z] = direction(start, end);
	return [-z, x];
}

/** Measures Euclidean distance in meters. */
export function distance(start: Point, end: Point): number {
	return Math.hypot(start[0] - end[0], start[1] - end[1]);
}

/** Projects two vectors onto each other without normalization. */
export function dot(first: Point, second: Point): number {
	return first[0] * second[0] + first[1] * second[1];
}

/** Returns twice the signed triangle area, positive for a left turn. */
export function turn(start: Point, middle: Point, end: Point): number {
	return (
		(middle[0] - start[0]) * (end[1] - start[1]) - (middle[1] - start[1]) * (end[0] - start[0])
	);
}

/** Interpolates along a directed segment, with endpoints at zero and one. */
export function mix(start: Point, end: Point, fraction: number): Point {
	return [start[0] + fraction * (end[0] - start[0]), start[1] + fraction * (end[1] - start[1])];
}

/** Returns the point halfway along a segment. */
export function midpoint(start: Point, end: Point): Point {
	return mix(start, end, HALFWAY);
}

/** Averages vertex positions with equal weight. */
export function center(points: Ring): Point {
	let x = 0;
	let z = 0;
	for (const point of points) {
		x += point[0] / points.length;
		z += point[1] / points.length;
	}
	return [x, z];
}

/** Measures signed area in square meters relative to the first vertex. */
export function area(ring: Ring): number {
	let twiceArea = 0;
	for (let i = 2; i < ring.length; i++) twiceArea += turn(ring[0], ring[i - 1], ring[i]);
	return twiceArea / 2;
}

/** Removes an optional closing point for topology calculations. */
export function openRing(ring: Ring): Ring {
	if (ring.length > 1 && distance(ring[0], ring[ring.length - 1]) <= tolerance)
		return ring.slice(0, -1);
	return ring;
}

/** Enumerates sides including the closing edge. */
export function edges(ring: Ring): Edge[] {
	return ring.map((point, i) => [point, ring[(i + 1) % ring.length]]);
}

/** Computes axis-aligned bounds. */
export function bounds(points: Ring): Bounds {
	let left = Infinity;
	let right = -Infinity;
	let bottom = Infinity;
	let top = -Infinity;
	for (const [x, z] of points) {
		left = Math.min(left, x);
		right = Math.max(right, x);
		bottom = Math.min(bottom, z);
		top = Math.max(top, z);
	}
	return { min: [left, bottom], max: [right, top] };
}

/** Includes boxes that touch within the weld distance. */
export function overlaps(first: Bounds, second: Bounds, epsilon: number): boolean {
	return first.min.every(
		(value, i) => value <= second.max[i] + epsilon && first.max[i] >= second.min[i] - epsilon
	);
}

/** Tests ring membership by counting horizontal ray crossings. */
export function contains(ring: Ring, [x, z]: Point): boolean {
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [startX, startZ] = ring[j];
		const [endX, endZ] = ring[i];
		if (startZ > z === endZ > z) continue;
		const crossing = startX + ((z - startZ) * (endX - startX)) / (endZ - startZ);
		if (x < crossing) inside = !inside;
	}
	return inside;
}

/** Projects a point onto the edge's unbounded parameter axis. */
export function parameter(point: Point, [start, end]: Edge): number {
	const direction = subtract(end, start);
	return dot(subtract(point, start), direction) / dot(direction, direction);
}

/** Includes the two endpoints within the supplied tolerance in meters. */
export function onEdge(point: Point, edge: Edge, epsilon: number = tolerance): boolean {
	const fraction = parameter(point, edge);
	const margin = epsilon / distance(...edge);
	if (fraction < -margin || fraction > 1 + margin) return false;
	return distance(point, mix(...edge, fraction)) <= epsilon;
}

/** Visits potential stops from an X-sorted vertex table within the side's bounds. */
export function* interiorPoints(side: Edge, vertices: Ring, epsilon: number): Generator<Point> {
	const { min, max } = bounds(side);

	let low = 0;
	let high = vertices.length;
	while (low < high) {
		const middle = (low + high) >>> 1;
		if (vertices[middle][0] < min[0] - epsilon) low = middle + 1;
		else high = middle;
	}
	for (let i = low; i < vertices.length && vertices[i][0] <= max[0] + epsilon; i++) {
		const point = vertices[i];
		if (point[1] < min[1] - epsilon || point[1] > max[1] + epsilon || side.includes(point))
			continue;
		if (onEdge(point, side, epsilon)) yield point;
	}
}

/** Finds an isolated crossing. Collinear overlaps are handled by endpoint tests. */
export function intersection(
	first: Edge,
	second: Edge,
	epsilon: number = tolerance
): Point | undefined {
	const along = subtract(first[1], first[0]);
	const across = subtract(second[1], second[0]);
	const determinant = cross(along, across);
	if (Math.abs(determinant) <= epsilon * Math.min(distance(...first), distance(...second))) return;
	const fraction = cross(subtract(second[0], first[0]), across) / determinant;
	const point = mix(...first, fraction);
	if (onEdge(point, first, epsilon) && onEdge(point, second, epsilon)) return point;
}

/** Keeps only true corners, ignoring intermediate stops along a straight seam. */
export function cornerIndices(ring: Ring, epsilon: number): number[] {
	return ring.flatMap((point, i) => {
		const previous = ring[(i + ring.length - 1) % ring.length];
		const next = ring[(i + 1) % ring.length];
		return Math.abs(turn(previous, point, next)) > epsilon * distance(previous, next) ? [i] : [];
	});
}

/** Requires a strictly positive turn at every corner. */
export function convex(ring: Ring): boolean {
	return ring.every(
		(point, i) => turn(point, ring[(i + 1) % ring.length], ring[(i + 2) % ring.length]) > 0
	);
}

/** Identifies a directed edge by its welded coordinates. */
export function edgeKey([start, end]: Edge): string {
	return `${start}:${end}`;
}

function cross(first: Point, second: Point): number {
	return first[0] * second[1] - first[1] * second[0];
}
