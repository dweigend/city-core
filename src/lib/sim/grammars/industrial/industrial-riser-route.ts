/** Plans the elevation and wall distance of a riser past the reservations on its lane. */

import type { SurfaceBand } from './industrial-occupancy.ts';
import { section } from './industrial-sections.ts';
import { edgeWidth, type TierLattice } from './industrial-topology.ts';

/** One bend or fold of a riser: elevation and distance from the wall in meters. */
export interface RiserStop {
	readonly y: number;
	readonly offset: number;
}

/** Riser distance from an unobstructed wall in meters. */
export const STANDOFF = 0.81;
/** Farthest detour from the wall. Lanes with deeper obstacles stay free of risers. */
const MAX_OFFSET = 2;
/** Clearances of a detour in front of, and above or below, a reservation. */
const DEPTH_CLEARANCE = 0.34;
const HEIGHT_CLEARANCE = 0.42;
/** Shortest straight between two bends, so that elbows never overlap. */
const MIN_STRAIGHT = 0.95;
/** Smallest step between the wall lane and the detour. */
const MIN_STEP = 0.5;
/** Profile folds closer than this to a bend are absorbed by its elbow. */
const FOLD_CLEARANCE = 0.4;
/** Narrowest wall that carries a riser foot, in meters and as a share of the widest section. */
const MIN_FOOT = 1.5;
const MIN_FOOT_SHARE = 0.5;

/** Riser stations from foot to tip, or undefined where the lane is too short or too obstructed. */
export function riserStops(
	tier: TierLattice,
	edge: number,
	bands: readonly SurfaceBand[]
): RiserStop[] | undefined {
	const [start, finish] = riserExtent(tier, edge, bands);
	if (finish <= start + MIN_STRAIGHT) return;
	const near = bands.filter(
		(band) => band.bottom - HEIGHT_CLEARANCE < finish && band.top + HEIGHT_CLEARANCE > start
	);
	const detour = Math.max(STANDOFF, ...near.map(({ far }) => far + DEPTH_CLEARANCE));
	if (detour > MAX_OFFSET) return;
	const direct = detour - STANDOFF < MIN_STEP;
	const blocked = direct ? [] : detourIntervals(near, start, finish);
	const bends = [{ y: start, offset: direct ? detour : STANDOFF }];
	for (const [bottom, top] of blocked) {
		if (bottom <= start) bends.pop();
		else bends.push({ y: bottom, offset: STANDOFF });
		bends.push({ y: bottom, offset: detour }, { y: top, offset: detour });
		if (top < finish) bends.push({ y: top, offset: STANDOFF });
	}
	const { y, offset } = bends[bends.length - 1];
	if (y < finish) bends.push({ y: finish, offset });
	return withFolds(tier, bends);
}

/** Foot and tip elevations on wide wall, below the parapet and any reservation near the tip. */
function riserExtent(
	tier: TierLattice,
	edge: number,
	bands: readonly SurfaceBand[]
): readonly [start: number, finish: number] {
	const { bottomY, topY, openTop } = tier.volume;
	const foot = Math.min(MIN_FOOT, edgeWidth(tier.reference, edge) * MIN_FOOT_SHARE);
	const ground = bottomY + Math.min(0.55, (topY - bottomY) * 0.15);
	const firstWide = tier.profile.find(({ ring }) => edgeWidth(ring, edge) >= foot)?.y ?? topY;
	const start = section(tier, edge, ground).width >= foot ? ground : firstWide;
	const shoulder = tier.profile.find(({ ring }) => ring === tier.reference)?.y ?? topY;
	const top = openTop ? shoulder + (topY - shoulder) * 0.22 : topY - 0.96;
	const limit = Math.min(topY - 0.14, top);
	const ceilings = bands.map(({ bottom }) => bottom - HEIGHT_CLEARANCE);
	const low = ceilings.filter((y) => y > limit - MIN_STRAIGHT && y < limit);
	return [start, Math.min(limit, ...low)];
}

/** Padded reservations merged across gaps too short to return to the wall. */
function detourIntervals(
	bands: readonly SurfaceBand[],
	start: number,
	finish: number
): [bottom: number, top: number][] {
	const merged: [number, number][] = [];
	for (const band of [...bands].sort((a, b) => a.bottom - b.bottom)) {
		const padded = [band.bottom - HEIGHT_CLEARANCE, band.top + HEIGHT_CLEARANCE];
		const bottom = padded[0] < start + MIN_STRAIGHT ? start : padded[0];
		const top = padded[1] > finish - MIN_STRAIGHT ? finish : padded[1];
		const last = merged[merged.length - 1];
		if (last && bottom - last[1] < MIN_STRAIGHT) last[1] = Math.max(last[1], top);
		else merged.push([bottom, top]);
	}
	return merged;
}

/** Follows the wall profile between the bends. */
function withFolds(tier: TierLattice, bends: readonly RiserStop[]): RiserStop[] {
	return bends.flatMap((bend, i) => {
		const next = bends[i + 1];
		if (!next || next.y === bend.y) return [bend];
		const folds = tier.profile.filter(
			({ y }) => y > bend.y + FOLD_CLEARANCE && y < next.y - FOLD_CLEARANCE
		);
		return [bend, ...folds.map(({ y }) => ({ y, offset: bend.offset }))];
	});
}
