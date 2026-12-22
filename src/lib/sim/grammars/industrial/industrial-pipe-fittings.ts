/** Flanges on riser straights and the clips that hold a riser group to its wall. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import type { TierComponents } from './industrial-bands.ts';
import { INDUSTRIAL_DETAIL } from './industrial-detail.ts';
import { type RiserStop, STANDOFF } from './industrial-riser-route.ts';
import { section, UP, type WallEdge } from './industrial-sections.ts';

/** Shortest straight that carries a flange, in meters. */
const MIN_FLANGED = 0.95;
/** Clip pitch along a straight, and the profile of its rail and standoffs in meters. */
const CLIP_PITCH = 2.6;
const CLIP_PROFILE = [0.07, 0.07] as const;

/** Collars halfway along the longer straights of one riser. */
export function emitFlanges(
	members: TierComponents['members'],
	points: readonly Vector3[],
	radius: number
): void {
	for (let i = 1; i < points.length; i++) {
		const delta = points[i].clone().sub(points[i - 1]);
		if (delta.length() <= MIN_FLANGED) continue;
		const middle = points[i - 1].clone().lerp(points[i], 0.5);
		const half = delta.normalize().multiplyScalar(0.07);
		members.pipe(middle.clone().sub(half), middle.clone().add(half), radius * 1.24, 'metal');
	}
}

/**
 * Rails behind the pipes on two standoffs, spaced evenly between the ends and the flange of every
 * straight in the wall lane. Detours stay free, because a gallery fills the space behind them.
 * Below the fittings tier only the lowest and highest clip remain, which still anchor the group.
 */
export function emitClips(
	{ tier, members }: Pick<TierComponents, 'tier' | 'members'>,
	edge: number,
	axes: readonly number[],
	stops: readonly RiserStop[],
	radius: number
): void {
	const complete = members.detail >= INDUSTRIAL_DETAIL.fittings;
	for (let i = 1; i < stops.length; i++) {
		const [lower, upper] = [stops[i - 1], stops[i]];
		const length = upper.y - lower.y;
		if (upper.offset !== lower.offset || upper.offset > STANDOFF + 0.1) continue;
		if (length <= MIN_FLANGED) continue;
		const clips = 2 * Math.max(1, Math.round(length / CLIP_PITCH / 2));
		for (let k = 0; k < clips; k += complete ? 1 : clips - 1) {
			const wall = section(tier, edge, lower.y + (length * (k + 0.5)) / clips);
			emitClip(members, wall, axes, [upper.offset - radius, radius]);
		}
	}
}

/** One rail across the riser group with a standoff behind both outer pipes. */
function emitClip(
	members: TierComponents['members'],
	wall: WallEdge,
	axes: readonly number[],
	[reach, radius]: readonly [number, number]
): void {
	const [first, last] = [axes[0], axes[axes.length - 1]];
	const overhang = Math.max(radius, 0.12) / wall.width;
	const ends = [wall.point(first - overhang, reach), wall.point(last + overhang, reach)];
	members.box(ends[0], ends[1], UP, CLIP_PROFILE);
	for (const u of new Set([first, last])) {
		members.box(wall.point(u), wall.point(u, reach), UP, CLIP_PROFILE);
	}
}
