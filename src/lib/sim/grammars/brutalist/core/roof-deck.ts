/** Closes a roof deck around the service cores that fit its usable footprint. */

import { type SurfacePoint, type WallFrame, wallPoint } from './brutalist-frame.ts';
import { ARRIS, patch, ROOF, UP, WALL } from './brutalist-patch.ts';
import type { BrutalistWriter } from './brutalist-writer.ts';
import { coreFootprints, type Footprint } from './core-footprint.ts';

/** Maximum bevel of the cap in meters. */
export const CAP = 0.08;

/** Closes a horizontal deck and seals the windowless cores that fit inside its rim. */
export function roofDeck(
	opaque: BrutalistWriter,
	frame: WallFrame,
	rim: readonly SurfacePoint[],
	{ y, margin, heights }: { y: number; margin: number; heights: readonly number[] }
): void {
	const footprints = coreFootprints(frame, rim, margin, heights.length);
	const bases = footprints.map((bounds) => planRing(frame, bounds, y));
	patch(opaque, rim, bases, UP, ROOF);
	for (const [i, base] of bases.entries()) core(opaque, frame, footprints[i], base, y + heights[i]);
}

function core(
	opaque: BrutalistWriter,
	frame: WallFrame,
	bounds: Footprint,
	base: SurfacePoint[],
	y: number
): void {
	const bevel = Math.min(CAP, (frame.origin.y + y - base[0].point.y) * 0.5);
	const upper = planRing(frame, bounds, y - bevel);
	const [left, right, near, far] = bounds;
	const inset = Math.min(CAP, (right - left) / 4, (far - near) / 4);
	const cap = planRing(frame, [left + inset, right - inset, near + inset, far - inset], y);
	for (let i = 0; i < 4; i++) {
		const j = (i + 1) % 4;
		opaque.strip([base[i], base[j], upper[j], upper[i]], WALL);
		opaque.strip([upper[i], upper[j], cap[j], cap[i]], ARRIS);
	}
	opaque.strip(cap, ROOF);
}

function planRing(
	frame: WallFrame,
	[left, right, near, far]: Footprint,
	y: number
): SurfacePoint[] {
	return [
		wallPoint(frame, left, y, near),
		wallPoint(frame, right, y, near),
		wallPoint(frame, right, y, far),
		wallPoint(frame, left, y, far)
	];
}
