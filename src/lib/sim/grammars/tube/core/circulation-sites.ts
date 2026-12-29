/** Free strips and floor levels that external circulation may serve. */

import type { TubeTier, TubeWall } from './tube-types.ts';
import { toPlan } from './wall-frame.ts';
import { rayLength } from './wall-rays.ts';

/** Free strip in front of a wall, along x in meters. */
export interface CirculationSite {
	readonly wall: TubeWall;
	readonly x0: number;
	readonly x1: number;
}

/** Depth of external circulation in front of the exoskeleton in meters. */
const CIRCULATION_DEPTH = 3.6;
/** Shortest and longest site in meters. */
const SITE_WIDTH = { min: 5, max: 42 } as const;
/** Smallest rise between two served floors in meters. */
const MIN_RISE = 2.2;

/** All dressed walls whose circulation strip is free, in ring order; empty on drums. */
export function openSites(tier: TubeTier): CirculationSite[] {
	return tier.dressed.flatMap((wall) => {
		const site = wall.facets === 1 ? siteOf(wall) : undefined;
		// Twice the depth keeps facing strips in an inner corner apart.
		return site && isOpen(tier, site, (tier.exo + CIRCULATION_DEPTH) * 2) ? [site] : [];
	});
}

/** Heights of the ground and of every floor that circulation serves. */
export function floorLevels({ storeys, height, loft }: TubeTier): number[] {
	const levels = [0];
	for (const { y0 } of storeys) if (y0 - levels[levels.length - 1] >= MIN_RISE) levels.push(y0);
	// Circulation leaves a slope where its walls get too narrow.
	if (loft) return levels.filter((y) => y <= loft.served);
	return levels.length > 1 || height < 2.5 ? levels : [0, height];
}

function siteOf(wall: TubeWall): CirculationSite | undefined {
	const span = Math.min(wall.width - 1, SITE_WIDTH.max);
	if (span < SITE_WIDTH.min) return undefined;
	return { wall, x0: (wall.width - span) / 2, x1: (wall.width + span) / 2 };
}

function isOpen({ scopes }: TubeTier, { wall, x0, x1 }: CirculationSite, depth: number): boolean {
	return [x0, (x0 + x1) / 2, x1].every((x) => {
		const [px, pz] = toPlan(wall, [x, depth]);
		const isBehind = wall.partyPlanes.every((plane) => plane.x * px + plane.z * pz < plane.offset);
		return isBehind && rayLength(scopes, wall, x, 1) > depth;
	});
}
