/** Quantizes the continuous `detailLevel` into the ornament groups that a near-view mesh carries. */

import type { FacadeLod } from '../facade/facade-types.ts';

/** Lowest detail tier that still carries each ornament group. */
export const INDUSTRIAL_DETAIL = Object.freeze({
	/** Bay mullions, and the posts and webs inside truss frames. */
	subdivision: 1,
	/** Catwalk railings and louvers. */
	fixtures: 2,
	/** Pipe flanges, clips between the end anchors of a riser, canopy tie-rods and silo foot rings. */
	fittings: 3
});

/** Detail levels from which tier 1, 2 and 3 apply. */
const TIER_STARTS = [0.35, 0.6, 0.85] as const;

/**
 * Detail tier of one build, from 0 (primary components only) to 3 (every ornament group). All groups
 * belong to the near view, so LOD 1 and 2 share tier 0 and one cached mesh at every detail level.
 */
export function detailTier(detailLevel: number, lod: FacadeLod): number {
	return lod === 0 ? TIER_STARTS.filter((start) => detailLevel >= start).length : 0;
}
