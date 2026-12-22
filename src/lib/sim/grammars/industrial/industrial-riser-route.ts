/** Plans the elevation and wall distance of a riser past the reservations on its lane. */

import { spansOverlap, type TierSite } from './industrial-tier-site.ts';
import { edgeWidth, type Range } from './industrial-topology.ts';

/** One bend or fold of a riser: elevation and distance from the wall in meters. */
export type RiserStop = Readonly<Record<'y' | 'offset', number>>;

/** Riser distance from an unobstructed wall in meters. */
export const STANDOFF = 0.81;
/** Farthest detour from the wall. Lanes with deeper obstacles stay free of risers. */
const MAX_OFFSET = 2;
/** Clearances of a detour in front of, and above or below, a reservation. */
const CLEARANCE = { depth: 0.34, height: 0.42 } as const;
/** Shortest straight between two bends, so that elbows never overlap. */
const MIN_STRAIGHT = 0.95;
/** Smallest step between the wall lane and the detour. */
const MIN_STEP = 0.5;
/** Profile folds closer than this to a bend are absorbed by its elbow. */
const FOLD_CLEARANCE = 0.4;
/** Narrowest wall that carries a riser foot, in meters and as a share of the widest section. */
const FOOT = { width: 1.5, share: 0.5 } as const;

/** Riser stations from foot to tip. None where the lane is too short or too obstructed. */
export function riserStops(site: TierSite, edge: number, span: Range): RiserStop[] {
	const { depth, height } = CLEARANCE;
	const taken = site.bands[edge].filter((band) => spansOverlap(band.span, span));
	const padded = taken.map(({ bottom, top }): Range => [bottom - height, top + height]);
	const extent = riserExtent(site, edge, padded);
	const [start, finish] = extent;
	const isNear = ([bottom, top]: Range) => bottom < finish && top > start;
	const near = taken.filter((_, i) => isNear(padded[i]));
	const detour = Math.max(STANDOFF, ...near.map(({ far }) => far + depth));
	if (finish <= start + MIN_STRAIGHT || detour > MAX_OFFSET) return [];
	const direct = detour - STANDOFF < MIN_STEP;
	const lane = direct ? detour : STANDOFF;
	const bends = [{ y: start, offset: lane }];
	for (const [bottom, top] of direct ? [] : detourIntervals(padded.filter(isNear), extent)) {
		if (bottom <= start) bends.pop();
		else bends.push({ y: bottom, offset: lane });
		bends.push({ y: bottom, offset: detour }, { y: top, offset: detour });
		if (top < finish) bends.push({ y: top, offset: lane });
	}
	const last = bends[bends.length - 1];
	if (last.y < finish) bends.push({ ...last, y: finish });
	return bends.flatMap((bend, i) => {
		const next = bends[i + 1] ?? bend;
		const folds = site.tier.folds(bend.y + FOLD_CLEARANCE, next.y - FOLD_CLEARANCE);
		return [bend, ...folds.map((y) => ({ y, offset: bend.offset }))];
	});
}

/** Foot and tip elevations on wide wall, below the parapet and any reservation near the tip. */
function riserExtent(site: TierSite, edge: number, taken: readonly Range[]): Range {
	const { reference, profile, shoulder, volume } = site.tier;
	const { bottomY, topY, openTop } = volume;
	const foot = Math.min(FOOT.width, edgeWidth(reference, edge) * FOOT.share);
	const ground = bottomY + Math.min(0.55, (topY - bottomY) * 0.15);
	const firstWide = profile.find(({ ring }) => edgeWidth(ring, edge) >= foot)?.y ?? topY;
	const start = site.wall(edge, ground).width >= foot ? ground : firstWide;
	const top = openTop ? shoulder + (topY - shoulder) * 0.22 : topY - 0.96;
	const limit = Math.min(topY - 0.14, top);
	const ceilings = taken.map(([bottom]) => bottom);
	const low = ceilings.filter((y) => y > limit - MIN_STRAIGHT && y < limit);
	return [start, Math.min(limit, ...low)];
}

/** Padded reservations merged across gaps too short to return to the wall. */
function detourIntervals(bands: readonly Range[], [start, finish]: Range): Range[] {
	const merged: [number, number][] = [];
	for (const [low, high] of [...bands].sort((a, b) => a[0] - b[0])) {
		const bottom = low < start + MIN_STRAIGHT ? start : low;
		const top = high > finish - MIN_STRAIGHT ? finish : high;
		const last = merged[merged.length - 1];
		if (last && bottom - last[1] < MIN_STRAIGHT) last[1] = Math.max(last[1], top);
		else merged.push([bottom, top]);
	}
	return merged;
}
