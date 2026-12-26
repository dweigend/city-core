/** Screens the walls with one repeated concrete cassette in front of floor-aligned glass. */

import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import type { BrutalistTier, TierDesign } from '../brutalist-tier.ts';
import { buildCellFacade } from '../core/cell-facade.ts';
import type { DrumFrame } from '../drum-shell.ts';
import { cassettePattern } from '../patterns/cassette.ts';

/** Cassettes joined in both directions, from the authored module to the last resort, per LOD. */
const MERGES = [
	[1, 2, 4],
	[1, 2, 4],
	[2, 3, 4, 6, 8]
] as const;

/** Builds the ventilated screen; `cut: 0` closes every cassette with a blind concrete back. */
export function buildCobogo(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	const [pattern, ...coarser] = MERGES[lod].map(cassettePattern);
	const blind = design.cut === 0 ? () => true : undefined;
	return buildCellFacade(tier, design, lod, { pattern, coarser, blind, mullion: Infinity }, drum);
}
