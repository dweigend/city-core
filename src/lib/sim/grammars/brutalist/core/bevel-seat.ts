/** Insets aperture rings corner by corner, for chamfers and for ribs of even width. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { isSimpleRing } from './ring-clearance.ts';

/** Shortest edge, in meters, that an inset may leave. */
const MIN_EDGE = 0.01;
/** Smallest sum of one and the cosine between two edge normals; sharper corners have no inset. */
const MIN_TURN = 0.1;

/**
 * Seat behind the chamfer of an aperture, with one corner per rim corner. Star-shaped rims shrink
 * toward their center and other ones, if `mitred`, by an even inset. A rim without room for either
 * is returned unchanged.
 */
export function bevelSeat(ring: Vector2[], limit: number, mitred: boolean): Vector2[] {
	const center = ring
		.reduce((sum, point) => sum.add(point), new Vector2())
		.divideScalar(ring.length);
	const clearance = ring.reduce((minimum, a, i) => {
		const edge = ring[(i + 1) % ring.length].clone().sub(a);
		return Math.min(minimum, edge.cross(center.clone().sub(a)) / edge.length());
	}, Infinity);
	if (clearance < 0.04) return (mitred && mitreInset(ring, limit)) || ring;
	const radius = Math.max(...ring.map((point) => point.distanceTo(center)));
	const fraction = Math.min(0.13, limit / radius);
	return ring.map((point) => point.clone().lerp(center, fraction));
}

/**
 * Moves every edge of a simple counterclockwise ring inward and keeps all of its corners. Returns
 * undefined where an edge would vanish or the ring would cross itself.
 */
export function mitreInset(ring: readonly Vector2[], distance: number): Vector2[] | undefined {
	const edges = ring.map((point, i) => ring[(i + 1) % ring.length].clone().sub(point).normalize());
	const turns = edges.map((edge, i) => 1 + edge.dot(edges[(i || ring.length) - 1]));
	if (Math.min(...turns) < MIN_TURN) return undefined;
	const inner = ring.map((point, i) => {
		const bisector = edges[(i || ring.length) - 1].clone().add(edges[i]);
		const shift = new Vector2(-bisector.y, bisector.x).multiplyScalar(distance / turns[i]);
		return shift.add(point);
	});
	const valid = inner.every((point, i) => {
		const next = inner[(i + 1) % inner.length];
		return next.clone().sub(point).dot(edges[i]) >= MIN_EDGE;
	});
	return valid && isSimpleRing(inner) ? inner : undefined;
}
