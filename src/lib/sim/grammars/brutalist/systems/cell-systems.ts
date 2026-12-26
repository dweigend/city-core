/** Perforates the walls with aperiodic rhombs or with the cells of a foam. */

import type { Vector2 } from 'three/src/math/Vector2.js';
import { hashSeed, rng } from '../../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import type { BrutalistTier, TierDesign } from '../brutalist-tier.ts';
import { buildCellFacade, clippedHole } from '../core/cell-facade.ts';
import { insetCell, signedArea } from '../core/convex-cell.ts';
import type { DrumFrame } from '../drum-shell.ts';
import { crystalFoam, relaxedFoam } from '../patterns/foam-sites.ts';
import { multigridRhombs } from '../patterns/multigrid.ts';
import type { PatternChart, WallPattern } from '../patterns/pattern-types.ts';
import { powerCells } from '../patterns/power-cells.ts';

/** Convex tile and the width of its ribs relative to the other tiles of the wall. */
interface RibbedCell {
	readonly ring: readonly Vector2[];
	readonly rib: number;
}

/** Largest seeded deviation of one rhomb's ribs from their common width. */
const RIB_VARIATION = 0.15;
/** Smallest share of an aperture that may remain at the border; lesser shards stay concrete. */
const MIN_REMNANT = 0.3;
const BISECTIONS = 24;

/** Builds the Penrose shell, or the Ammann–Beenker one for `octagonal`; `bay` is the tile edge. */
export function buildQuasicrystal(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	return buildCellFacade(tier, design, lod, { pattern: sharedPlans(tier, rhombs) }, drum);
}

/** Builds the relaxed Laguerre foam, or a section of the Weaire–Phelan foam for `a15`. */
export function buildFoam(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	return buildCellFacade(tier, design, lod, { pattern: sharedPlans(tier, bubbles) }, drum);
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
 * Plans equal walls of a tier once. Their common seed comes from the tier, not from the first wall
 * of its kind, so no wall depends on a sibling (A6).
 */
function sharedPlans(tier: BrutalistTier, pattern: WallPattern): WallPattern {
	const plans = new Map<string, Vector2[][]>();
	const seed = hashSeed(tier.seed, 'cell-walls', tier.key);
	return (chart, design) => {
		const key = planKey(chart);
		const plan = plans.get(key) ?? pattern({ ...chart, seed }, design);
		plans.set(key, plan);
		return plan;
	};
}

/** All other chart values are equal within one tier. */
function planKey({ width, left, right }: PatternChart): string {
	return `${width}/${left}/${right}`;
}

/** Insets all cells by one rib width that leaves about `1 - solid` of their area open. */
function ribbedHoles(
	cells: readonly RibbedCell[],
	solid: number,
	chart: PatternChart
): Vector2[][] {
	const half = halfRib(cells, solid);
	return cells
		.map(({ ring, rib }) => insetCell(ring, half * rib))
		.filter((hole) => {
			const inside = clippedHole(hole, chart);
			return inside && signedArea(inside) >= MIN_REMNANT * signedArea(hole);
		});
}

/** Solves the half rib in meters with an area law that is exact for rhombs and close for foam. */
function halfRib(cells: readonly RibbedCell[], solid: number): number {
	const shares = cells.map(({ ring, rib }) => {
		const area = signedArea(ring);
		return { area, loss: (rib * perimeter(ring)) / (2 * area) };
	});
	const open = (1 - solid) * shares.reduce((sum, { area }) => sum + area, 0);
	const remaining = (inset: number) =>
		shares.reduce((sum, { area, loss }) => sum + area * Math.max(0, 1 - inset * loss) ** 2, 0);
	let near = 0;
	let far = Math.max(...shares.map(({ loss }) => 1 / loss));
	for (let i = 0; i < BISECTIONS; i++) {
		const middle = (near + far) / 2;
		if (remaining(middle) > open) near = middle;
		else far = middle;
	}
	return near;
}

function perimeter(ring: readonly Vector2[]): number {
	return ring.reduce((sum, point, i) => sum + point.distanceTo(ring[(i + 1) % ring.length]), 0);
}
