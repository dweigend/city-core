/** Perforates the walls with screens, aperiodic rhombs, foam cells or a labyrinth of bone struts. */

import { rng } from '../../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import { powerCells } from '../../facade/power-cells.ts';
import type { BrutalistPattern } from '../brutalist-params.ts';
import type { BrutalistTier, TierDesign } from '../core/brutalist-tier.ts';
import { buildCellFacade } from '../core/cell-facade.ts';
import type { DrumFrame } from '../core/drum-shell.ts';
import { simplifyRings } from '../core/simplify-ring.ts';
import { cassettePattern } from '../patterns/cassette.ts';
import { braid, chladni, moire } from '../patterns/fields.ts';
import { crystalFoam, relaxedFoam } from '../patterns/foam-sites.ts';
import { crystal, karst, voronoi } from '../patterns/mineral-cells.ts';
import { mondrian } from '../patterns/mondrian.ts';
import { multigridRhombs } from '../patterns/multigrid.ts';
import { sharedPlans } from '../patterns/pattern-cache.ts';
import type { ModularPattern, WallPattern } from '../patterns/pattern-types.ts';
import { ribbedHoles } from '../patterns/ribbed-cells.ts';
import { meander, truchet } from '../patterns/strands.ts';
import { cairo, girih, hexagon, weave } from '../patterns/tilings.ts';
import { trabecularPores } from '../patterns/trabecular-pores.ts';

/** Cassettes joined in both directions, from the authored module to the last resort, per LOD. */
const CASSETTE_MERGES = [
	[1, 2, 4],
	[1, 2, 4],
	[2, 3, 4, 6, 8]
] as const;

/** Largest seeded deviation of one rhomb's ribs from their common width. */
const RIB_VARIATION = 0.15;
/** Tolerance factors of the corridor borders, tried in order while the mesh budget is exceeded. */
const PORE_DETAIL = [1, 1.8, 3];

/** Seeded cells and spans, which keep their module and drop their smallest apertures on large walls. */
const CELL_PATTERNS: Partial<Record<BrutalistPattern, WallPattern>> = {
	voronoi,
	karst,
	crystal,
	mondrian
};

/** Repeated modules, which join neighbors on large or distant walls. */
const MODULAR_PATTERNS: Partial<Record<BrutalistPattern, ModularPattern>> = {
	chladni,
	moire,
	cairo,
	girih,
	truchet,
	weave,
	braid,
	meander,
	hexagon
};

/** Lattice steps joined into one module, from the authored one to the last resort, per LOD. */
const MODULE_MERGES = [
	[1, 1.5, 2],
	[1, 1.5, 2, 3],
	[1, 2, 3, 4, 6]
] as const;
/** Largest deviation from the exact curve per LOD, in meters. */
const TOLERANCE = [0.025, 0.08, 0.28] as const;

/** Builds the ventilated screen; `cut: 0` closes every aperture with a blind concrete back. */
export function buildCobogo(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	const curated = curatedPatterns(design.pattern, lod)?.map((law) => sharedPlans(tier, law));
	const patterns = curated ?? CASSETTE_MERGES[lod].map(cassettePattern);
	const lattice = design.pattern === 'mondrian';
	const law = { patterns, blind: design.cut === 0, mullion: Infinity, lattice };
	return buildCellFacade(tier, design, lod, law, drum);
}

/** Builds the Penrose shell, or the Ammann–Beenker one for `octagonal`; `bay` is the tile edge. */
export function buildQuasicrystal(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	const law = { patterns: [sharedPlans(tier, rhombs)], dropSlivers: true };
	return buildCellFacade(tier, design, lod, law, drum);
}

/** Builds the relaxed Laguerre foam, or a section of the Weaire–Phelan foam for `a15`. */
export function buildFoam(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	const law = { patterns: [sharedPlans(tier, bubbles)], dropSlivers: true };
	return buildCellFacade(tier, design, lod, law, drum);
}

/** Builds the bone-like shell, whose corridors lose corners before they lose number. */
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

/**
 * Returns the laws of a curated pattern from the richest to the coarsest, or undefined for a name
 * that is not curated.
 */
function curatedPatterns(name: BrutalistPattern, lod: FacadeLod): WallPattern[] | undefined {
	const cells = CELL_PATTERNS[name];
	const modules = MODULAR_PATTERNS[name];
	if (cells) return [(chart, design) => simplifyRings(cells(chart, design), TOLERANCE[lod])];
	return (
		modules &&
		MODULE_MERGES[lod].map(
			(merge) => (chart, design) =>
				simplifyRings(modules(chart, design, merge), TOLERANCE[lod] * merge)
		)
	);
}
