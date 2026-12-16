/** Unit axes in the XZ plane, including a zero heading for coincident points. */

import { type Point, subtract } from '../grid/planar-geometry.ts';

/** Normalizes a displacement without inventing a heading at zero length. */
export function unit([x, z]: Point): Point {
	const scale = Math.hypot(x, z) || 1;
	return [x / scale, z / scale];
}

/** Points along a street from its first endpoint to its last. */
export function direction(start: Point, end: Point): Point {
	return unit(subtract(end, start));
}

/** Points into the cell on the left of an oriented half-edge. */
export function normal(start: Point, end: Point): Point {
	const [x, z] = direction(start, end);
	return [-z, x];
}
