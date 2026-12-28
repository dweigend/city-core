/** Perforates a wall with grown cells: plain Voronoi, rounded karst craters or cleaved crystals. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { rng } from '../../../seeded-random.ts';
import { cellCentroid, clipHalfPlane, signedArea } from '../../facade/convex-cell.ts';
import type { FacadeLod } from '../../facade/facade-types.ts';
import { powerCells } from '../../facade/power-cells.ts';
import { type FoamLaw, relaxedFoam } from './foam-sites.ts';
import type { PatternChart, PatternDesign, WallPattern } from './pattern-types.ts';
import { type RibbedCell, ribbedHoles } from './ribbed-cells.ts';

/** Site spacing of each pattern as a share of the bay. */
const VORONOI = { spacing: 0.74, law: { jitter: 0.95, spread: 0, passes: 0 } };
const KARST = { spacing: 0.74, law: { jitter: 0.9, spread: 1, passes: 1 } };
const CRYSTAL = { spacing: 0.86, law: { jitter: 0.75, spread: 0.25, passes: 1 } };
/** Smallest crater in square meters. */
const MIN_CRATER = 0.3;
/** Height of the crystals divided by their width. */
const CRYSTAL_STRETCH = 1.9;
/** Turns of the cleavage planes against the wall axes, in radians. */
const CLEAVAGES = [0.45, 1.15, 2.3];
/** Seeded and graded deviation of crystal ribs from their common width. */
const CRYSTAL_RIB = 0.45;
const CRYSTAL_GRADE = 0.4;

/** Voronoi cells of loosely scattered sites. */
export const voronoi: WallPattern = (chart, design) =>
	ribbedHoles(plainCells(grownCells(chart, design, VORONOI)), design.solid, chart);

/** Craters of very different size; `gradient` lets them grow toward the crown or the ground. */
export const karst: WallPattern = (chart, design) => {
	const craters = ribbedHoles(plainCells(grownCells(chart, design, KARST)), design.solid, chart);
	return craters
		.filter((ring) => signedArea(ring) >= MIN_CRATER)
		.map((ring) => rounded(ring, chart.lod));
};

/** Upright crystals cleaved in two; `gradient` thins their ribs toward the crown or the ground. */
export const crystal: WallPattern = (chart, design) => {
	const { low, high, seed } = chart;
	const flat = { ...chart, low: low / CRYSTAL_STRETCH, high: high / CRYSTAL_STRETCH };
	const cells = grownCells(flat, design, CRYSTAL).map((cell) =>
		cell.map(({ x, y }) => new Vector2(x, y * CRYSTAL_STRETCH))
	);
	const shards = cells.flatMap((cell, i): RibbedCell[] => {
		const draw = rng(seed, `crystal/${i}`);
		const center = cellCentroid(cell);
		const angle = CLEAVAGES[Math.floor(draw() * CLEAVAGES.length)];
		const normal = new Vector2(Math.cos(angle), Math.sin(angle));
		const grade = 1 - CRYSTAL_GRADE * design.gradient * ((2 * (center.y - low)) / (high - low) - 1);
		return [1, -1].map((side) => {
			const facing = normal.clone().multiplyScalar(side);
			const rib = grade * (1 + CRYSTAL_RIB * (2 * draw() - 1));
			return { ring: clipHalfPlane(cell, facing, facing.dot(center)), rib };
		});
	});
	return ribbedHoles(shards, design.solid, chart);
};

function grownCells(
	chart: PatternChart,
	design: PatternDesign,
	{ spacing, law }: { spacing: number; law: FoamLaw }
): Vector2[][] {
	const bay = design.bay * spacing;
	const { sites, field } = relaxedFoam(chart, { ...design, bay }, law);
	return powerCells(sites, field, bay).filter((cell) => cell.length > 0);
}

function plainCells(cells: readonly Vector2[][]): RibbedCell[] {
	return cells.map((ring) => ({ ring, rib: 1 }));
}

/** Cuts every corner once at a quarter of its edges; the distant shell keeps the corners. */
function rounded(ring: Vector2[], lod: FacadeLod): Vector2[] {
	if (lod === 2) return ring;
	return ring.flatMap((point, i) => {
		const next = ring[(i + 1) % ring.length];
		return [point.clone().lerp(next, 0.25), point.clone().lerp(next, 0.75)];
	});
}
