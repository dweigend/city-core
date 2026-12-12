/** Validates and snapshots authored district rings without changing winding or closure. */

import { validateNumber } from '../value-validation.ts';
import {
	area,
	distance,
	type Edge,
	edges,
	intersection,
	onEdge,
	openRing,
	type Point,
	type Ring,
	tolerance
} from './planar-geometry.ts';

/** Accepts simple polygons with an optional repeated closing point. */
export function readRegion(value: unknown): Ring {
	if (!Array.isArray(value)) throw new RangeError('Grid region must be an array of points');
	const region = Array.from(value, (point, i) => readPoint(point, `region[${i}]`));
	const ring = openRing(region);
	if (ring.length < 3 || Math.abs(area(ring)) <= tolerance) {
		throw new RangeError('Grid region must enclose a nonzero area');
	}
	const sides = edges(ring);
	for (const [i, side] of sides.entries()) {
		const [start, end] = side;
		const next = ring[(i + 2) % ring.length];
		if (distance(...side) <= tolerance || onEdge(next, side) || onEdge(start, [end, next])) {
			throw new RangeError('Grid region must have distinct vertices without reversing edges');
		}
		const limit = i === 0 ? sides.length - 1 : sides.length;
		if (sides.slice(i + 2, limit).some((other) => touches(side, other))) {
			throw new RangeError('Grid region must be a simple polygon');
		}
	}
	return Object.freeze(region);
}

/** Validates and freezes one finite Float32-range [x, z] coordinate pair in meters. */
export function readPoint(value: unknown, label: string): Point {
	if (!Array.isArray(value) || value.length !== 2) {
		throw new RangeError(`${label} must be an [x, z] pair`);
	}
	const x = validateNumber(`${label}[0]`, value[0], COORDINATE);
	const z = validateNumber(`${label}[1]`, value[1], COORDINATE);
	return Object.freeze([x, z]);
}

const FLOAT32_MAX = (2 - 2 ** -23) * 2 ** 127;
const COORDINATE = { type: 'number', min: -FLOAT32_MAX, max: FLOAT32_MAX } as const;

function touches(first: Edge, second: Edge): boolean {
	return (
		intersection(first, second) !== undefined ||
		first.some((point) => onEdge(point, second)) ||
		second.some((point) => onEdge(point, first))
	);
}
