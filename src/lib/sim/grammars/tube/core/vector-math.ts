/** Linear mixes and vector operations on plain point tuples. */

import type { Point } from './tube-types.ts';

/** Mixes two numbers linearly. */
export function mix(from: number, to: number, t: number): number {
	return from + (to - from) * t;
}

/** Mixes two points linearly. */
export function mixPoint(from: Point, to: Point, t: number): Point {
	return [mix(from[0], to[0], t), mix(from[1], to[1], t), mix(from[2], to[2], t)];
}

/** Vector from `b` to `a`. */
export function minus(a: Point, b: Point): Point {
	return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

/** Scalar product. */
export function dot(a: Point, b: Point): number {
	return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** Vector product. */
export function cross(a: Point, b: Point): Point {
	return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** Scales a vector of non-zero length to unit length. */
export function normalize(vector: Point): Point {
	const length = Math.hypot(...vector);
	return [vector[0] / length, vector[1] / length, vector[2] / length];
}
