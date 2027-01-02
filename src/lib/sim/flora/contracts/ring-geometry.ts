/** Point tests for footprint polygons in the world XZ plane. */

import type { Vec2 } from '../../ports.ts';

/** True when a point lies inside a simple polygon (even-odd rule). */
export function ringContains(ring: readonly Vec2[], x: number, z: number): boolean {
	let isInside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		// Indexed reads: array patterns run the iterator protocol, which dominates this hot loop.
		const ax = ring[i][0];
		const az = ring[i][1];
		const bx = ring[j][0];
		const bz = ring[j][1];
		if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) isInside = !isInside;
	}
	return isInside;
}

/** Distance in meters from a point to a polygon, zero inside. */
export function ringDistance(ring: readonly Vec2[], x: number, z: number): number {
	if (ringContains(ring, x, z)) return 0;
	return Math.min(
		...ring.map((start, i) => segmentDistance(start, ring[(i + 1) % ring.length], x, z))
	);
}

/** Distance from a point to the segment between two points. */
function segmentDistance([ax, ay]: Vec2, [bx, by]: Vec2, x: number, y: number): number {
	const dx = bx - ax;
	const dy = by - ay;
	const along = ((x - ax) * dx + (y - ay) * dy) / Math.max(1e-9, dx * dx + dy * dy);
	const t = Math.min(1, Math.max(0, along));
	return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}
