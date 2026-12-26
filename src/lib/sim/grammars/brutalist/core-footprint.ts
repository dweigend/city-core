/** Places the service cores of a roof deck wholly inside its rim. */

import { Vector2 } from 'three/src/math/Vector2.js';
import type { WallFrame } from './brutalist-frame.ts';
import type { SurfacePoint } from './brutalist-writer.ts';

/** Core bounds in the chart of one wall: stations along it and inward depths in meters. */
export type Footprint = readonly [left: number, right: number, near: number, far: number];

/** Fractions of the clear span and depth. */
const LAYOUT: readonly Footprint[] = [
	[0.15, 0.51, 0.15, 0.48],
	[0.66, 0.85, 0.61, 0.84]
];
/** Successive scales toward the middle of the wall on tapering decks. */
const SCALES = [1, 0.8, 0.62, 0.48, 0.36] as const;
/** Free deck around a core and its smallest useful side after shrinking, in meters. */
const GAP = 0.1;
const MIN_SIDE = 0.9;

/** Fits up to `count` cores, shrinking them together and dropping those the rim cannot hold. */
export function coreFootprints(
	frame: WallFrame,
	rim: readonly SurfacePoint[],
	margin: number,
	count: number
): Footprint[] {
	const outline = rim.map(({ point: { x, z } }) => {
		const dx = x - frame.origin.x;
		const dz = z - frame.origin.z;
		return new Vector2(
			dx * frame.along.x + dz * frame.along.z,
			-dx * frame.normal.x - dz * frame.normal.z
		);
	});
	let best: Footprint[] = [];
	for (const scale of SCALES) {
		const fitting = LAYOUT.slice(0, count)
			.map((share) => placed(frame, share, margin, scale))
			.filter((bounds) => usable(bounds, scale) && holds(outline, bounds));
		if (fitting.length === count) return fitting;
		if (fitting.length > best.length) best = fitting;
	}
	return best;
}

function placed(
	{ width, reach }: WallFrame,
	[left, right, near, far]: Footprint,
	margin: number,
	scale: number
): Footprint {
	const span = width - 2 * margin;
	const depth = reach - 2 * margin;
	const across = (share: number) =>
		margin + span * (scale === 1 ? share : 0.5 + (share - 0.5) * scale);
	const inward = (share: number) => margin + depth * share * scale;
	return [across(left), across(right), inward(near), inward(far)];
}

function usable([left, right, near, far]: Footprint, scale: number): boolean {
	return Math.min(right - left, far - near) > (scale === 1 ? 0 : MIN_SIDE);
}

/** Whether the rectangle lies inside the outline without touching one of its edges. */
function holds(outline: readonly Vector2[], bounds: Footprint): boolean {
	const [left, right, near, far] = bounds;
	const loose: Footprint = [left - GAP, right + GAP, near - GAP, far + GAP];
	let inside = false;
	for (const [i, start] of outline.entries()) {
		const end = outline[(i + 1) % outline.length];
		if (enters(start, end, loose)) return false;
		const straddles = start.y > near !== end.y > near;
		if (straddles && left < start.x + ((end.x - start.x) * (near - start.y)) / (end.y - start.y))
			inside = !inside;
	}
	return inside;
}

/** Clips a segment against the rectangle and reports whether a part of it remains. */
function enters(start: Vector2, end: Vector2, [left, right, near, far]: Footprint): boolean {
	const dx = end.x - start.x;
	const dy = end.y - start.y;
	const [enterX, leaveX] = interval(start.x, dx, left, right);
	const [enterY, leaveY] = interval(start.y, dy, near, far);
	return Math.max(0, enterX, enterY) < Math.min(1, leaveX, leaveY);
}

function interval(start: number, delta: number, low: number, high: number): [number, number] {
	if (delta === 0) return start > low && start < high ? [-Infinity, Infinity] : [1, 0];
	const first = (low - start) / delta;
	const second = (high - start) / delta;
	return [Math.min(first, second), Math.max(first, second)];
}
