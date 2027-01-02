/** Signed distance from a wall point to the nearest opening, with the direction away from it. */

import type { SurfaceRect } from './surfaces.ts';

/** Distance in meters, negative inside an opening, and the unit direction that leads away. */
export interface OpeningDistance {
	readonly distance: number;
	readonly awayU: number;
	readonly awayV: number;
}

const NO_OPENING: OpeningDistance = { distance: Infinity, awayU: 0, awayV: 1 };

/** Finds the nearest opening closer than `reach` meters. Without one the distance is infinite. */
export function nearestOpening(
	openings: readonly SurfaceRect[],
	u: number,
	v: number,
	reach = Infinity
): OpeningDistance {
	let nearest: SurfaceRect | undefined;
	let distance = reach;
	for (const opening of openings) {
		const candidate = rectDistance(opening, u, v, 0, 0, distance);
		if (candidate >= distance) continue;
		distance = candidate;
		nearest = opening;
	}
	return nearest ? { distance, ...directionFrom(nearest, u, v) } : NO_OPENING;
}

/**
 * Distance in meters from an outline with the given half extents to a rectangle. A result of `limit`
 * or more may be a lower bound, which saves the square root for rectangles that are too far to matter.
 */
export function rectDistance(
	{ u0, v0, u1, v1 }: SurfaceRect,
	u: number,
	v: number,
	halfU = 0,
	halfV = 0,
	limit = Infinity
): number {
	const du = Math.abs(u - (u0 + u1) / 2) - (u1 - u0) / 2 - halfU;
	const dv = Math.abs(v - (v0 + v1) / 2) - (v1 - v0) / 2 - halfV;
	const longest = Math.max(du, dv);
	if (du <= 0 || dv <= 0 || longest >= limit) return longest;
	return Math.hypot(du, dv);
}

/** Points inside an opening leave it over the closest edge. */
function directionFrom({ u0, v0, u1, v1 }: SurfaceRect, u: number, v: number) {
	const du = u - (u0 + u1) / 2;
	const dv = v - (v0 + v1) / 2;
	const outU = Math.abs(du) - (u1 - u0) / 2;
	const outV = Math.abs(dv) - (v1 - v0) / 2;
	if (outU <= 0 && outV <= 0) {
		return outU > outV
			? { awayU: du >= 0 ? 1 : -1, awayV: 0 }
			: { awayU: 0, awayV: dv >= 0 ? 1 : -1 };
	}
	const [clearU, clearV] = [Math.max(outU, 0), Math.max(outV, 0)];
	const length = Math.hypot(clearU, clearV);
	if (length <= 1e-5) return { awayU: 0, awayV: 1 };
	return { awayU: (Math.sign(du) * clearU) / length, awayV: (Math.sign(dv) * clearV) / length };
}
