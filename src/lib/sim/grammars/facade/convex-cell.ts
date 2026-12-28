/** Clips, insets and measures counterclockwise convex cells of a metric wall chart. */

import { Vector2 } from 'three/src/math/Vector2.js';

/** Rectangular wall chart bounds in meters. */
export interface ChartRect {
	readonly left: number;
	readonly right: number;
	readonly low: number;
	readonly high: number;
}

/** Shorter edges, in meters, collapse into one corner. */
const MIN_EDGE = 1e-6;

/** Least opening span in meters; pinholes and slots narrower than 0.3 m stay concrete. */
export const MIN_SPAN = 0.15;

/** Keeps the part of a cell where `normal · point <= offset`; an empty array when none remains. */
export function clipHalfPlane(
	cell: readonly Vector2[],
	normal: Vector2,
	offset: number
): Vector2[] {
	const kept: Vector2[] = [];
	let before = cell[cell.length - 1];
	for (const point of cell) {
		const from = normal.dot(before) - offset;
		const to = normal.dot(point) - offset;
		if (from * to < 0) kept.push(before.clone().lerp(point, from / (from - to)));
		if (to <= 0) kept.push(point);
		before = point;
	}
	const corners = kept.filter(
		(point, i) => point.distanceTo(kept[(i + 1) % kept.length]) > MIN_EDGE
	);
	return corners.length < 3 ? [] : corners;
}

/** Moves every edge inward by `distance` meters; an empty array when the cell is too narrow. */
export function insetCell(cell: readonly Vector2[], distance: number): Vector2[] {
	let inner = cell.slice();
	for (const [i, start] of cell.entries()) {
		if (inner.length === 0) break;
		const edge = cell[(i + 1) % cell.length].clone().sub(start);
		const outward = new Vector2(edge.y, -edge.x).normalize();
		inner = clipHalfPlane(inner, outward, outward.dot(start) - distance);
	}
	return inner;
}

/** Area in square meters, positive for counterclockwise rings. */
export function signedArea(ring: readonly Vector2[]): number {
	return ring.reduce((sum, point, i) => sum + point.cross(ring[(i + 1) % ring.length]), 0) / 2;
}

/** Length of the closed outline in meters. */
export function perimeter(ring: readonly Vector2[]): number {
	return ring.reduce((sum, point, i) => sum + point.distanceTo(ring[(i + 1) % ring.length]), 0);
}

/** Area over perimeter in meters: half the width of a long slot. */
export function openingSpan(ring: readonly Vector2[]): number {
	return signedArea(ring) / perimeter(ring);
}

/** Center of mass of a ring with nonzero area. */
export function cellCentroid(ring: readonly Vector2[]): Vector2 {
	const [origin] = ring;
	const center = new Vector2();
	let total = 0;
	for (let i = 2; i < ring.length; i++) {
		const near = ring[i - 1].clone().sub(origin);
		const far = ring[i].clone().sub(origin);
		const weight = near.cross(far);
		center.addScaledVector(near.add(far), weight / 3);
		total += weight;
	}
	return center.divideScalar(total).add(origin);
}
