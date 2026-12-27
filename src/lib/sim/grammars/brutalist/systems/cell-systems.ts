/** Perforates the walls with screens, aperiodic rhombs, foam cells or bone pores. */

import { rng } from '../../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import type { BrutalistTier, TierDesign } from '../core/brutalist-tier.ts';
import { buildCellFacade } from '../core/cell-facade.ts';
import type { DrumFrame } from '../core/drum-shell.ts';
import { cassettePattern } from '../patterns/cassette.ts';
import { crystalFoam, relaxedFoam } from '../patterns/foam-sites.ts';
import { multigridRhombs } from '../patterns/multigrid.ts';
import { sharedPlans } from '../patterns/pattern-cache.ts';
import type { WallPattern } from '../patterns/pattern-types.ts';
import { powerCells } from '../patterns/power-cells.ts';
import { curatedPatterns } from '../patterns/registry.ts';
import { ribbedHoles } from '../patterns/ribbed-cells.ts';
import { trabecularPores } from '../patterns/trabecular-pores.ts';

/** Cassettes joined in both directions, from the authored module to the last resort, per LOD. */
const MERGES = [
	[1, 2, 4],
	[1, 2, 4],
	[2, 3, 4, 6, 8]
] as const;

/** Largest seeded deviation of one rhomb's ribs from their common width. */
const RIB_VARIATION = 0.15;
/** Tolerance factors of the pore borders, tried in order while the mesh budget is exceeded. */
const PORE_DETAIL = [1, 1.6];

/** Builds the ventilated screen; `cut: 0` closes every aperture with a blind concrete back. */
export function buildCobogo(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	const curated = curatedPatterns(design.pattern, lod)?.map((law) => sharedPlans(tier, law));
	const patterns = curated ?? MERGES[lod].map(cassettePattern);
	const law = { patterns, blind: design.cut === 0, mullion: Infinity };
	return buildCellFacade(tier, design, lod, law, drum);
}

/** Builds the Penrose shell, or the Ammann–Beenker one for `octagonal`; `bay` is the tile edge. */
export function buildQuasicrystal(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	return buildCellFacade(tier, design, lod, { patterns: [sharedPlans(tier, rhombs)] }, drum);
}

/** Builds the relaxed Laguerre foam, or a section of the Weaire–Phelan foam for `a15`. */
export function buildFoam(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	return buildCellFacade(tier, design, lod, { patterns: [sharedPlans(tier, bubbles)] }, drum);
}

/** Builds the bone-like shell, whose pores lose corners before they lose number. */
export function buildTrabecular(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	const patterns = PORE_DETAIL.map((detail) => sharedPlans(tier, trabecularPores(detail)));
	return buildCellFacade(tier, design, lod, { patterns }, drum);
}

const rhombs: WallPattern = (chart, { pattern, bay, solid }) => {
	const tiles = multigridRhombs(chart, pattern === 'octagonal' ? 4 : 5, bay, chart.seed);
	const cells = tiles.map(({ key, corners }) => ({
		ring: corners,
		rib: 1 + RIB_VARIATION * (2 * rng(chart.seed, key)() - 1)
	}));
	return ribbedHoles(cells, solid, chart);
};

const bubbles: WallPattern = (chart, design) => {
	const { sites, field } = (design.pattern === 'a15' ? crystalFoam : relaxedFoam)(chart, design);
	const cells = powerCells(sites, field, design.bay).filter((cell) => cell.length > 0);
	return ribbedHoles(
		cells.map((ring) => ({ ring, rib: 1 })),
		design.solid,
		chart
	);
};
