/** Grows bone-like pores along the principal stresses of a wall. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { cellCentroid, signedArea } from '../core/convex-cell.ts';
import { type RecentValues, recall } from '../core/recent-values.ts';
import { simplifyRings } from '../core/simplify-ring.ts';
import { type BoneChart, type BoneField, growBone } from './bone-field.ts';
import { fieldHoles, shareLevel } from './field-holes.ts';
import { relaxedFoam } from './foam-sites.ts';
import type { PatternChart, PatternDesign, WallPattern } from './pattern-types.ts';
import { powerCells } from './power-cells.ts';
import { ribbedHoles } from './ribbed-cells.ts';

/** Change of the opening level between mid-height and the crown at full `gradient`. */
const GRADE = 0.5;
/** Smallest pore in square meters, and the bay-storeys that must hold at least one pore. */
const MIN_PORE = 0.25;
const PORE_SHARE = 2;
/** Shrinks the open share while merged pores are too few. */
const SHRINK = 0.85;
const TRIALS = 7;
/** Largest deviation from the traced border per LOD, in meters. */
const TOLERANCE = [0.04, 0.1, 0.28] as const;

/** Traced pores by wall size, seed and relevant parameters; all LODs of a wall share one entry. */
const tracedPores: RecentValues<Vector2[][]> = new Map();

/** Pores as smooth rings; `coarseness` multiplies their tolerance to fit a mesh budget. */
export function trabecularPores(coarseness: number): WallPattern {
	return (chart, design) =>
		simplifyRings(cachedPores(chart, design), TOLERANCE[chart.lod] * coarseness);
}

function cachedPores({ lod: _, ...chart }: PatternChart, design: PatternDesign): Vector2[][] {
	const { bay, solid, gradient } = design;
	const key = JSON.stringify([chart, bay, solid, gradient]);
	return recall(tracedPores, key, () => {
		const field = growBone(chart, design.bay);
		return tracePores(field, chart, design) ?? modulatedFoam(field, { ...chart, lod: 0 }, design);
	});
}

/** Traces the pores at the authored open share or below, or nothing when they stay too few. */
function tracePores(
	field: BoneField,
	{ low, high, floor }: BoneChart,
	{ bay, solid, gradient }: PatternDesign
): Vector2[][] | undefined {
	const { columns, rows, parts, left, width } = field;
	const graded = field.values.map((value, i) => {
		const rise = (2 * (Math.floor(i / columns) + 0.5)) / rows - 1;
		return value / (1 - GRADE * gradient * rise);
	});
	const required = (width * (high - low)) / (bay * floor * PORE_SHARE);
	const scale = new Vector2(width / columns, (high - low) / rows);
	for (let trial = 0; trial < TRIALS; trial++) {
		const level = shareLevel(graded, 1 - (1 - solid) * SHRINK ** trial);
		const rings = fieldHoles({ columns, rows, values: graded.map((value) => value - level) });
		const pores = rings
			.map((ring) => ring.map((point) => point.multiply(scale).add(new Vector2(left, low))))
			.filter((ring) => signedArea(ring) >= MIN_PORE);
		if (pores.length < required) continue;
		return Array.from({ length: parts }, (_, part) =>
			pores.map((ring) => ring.map(({ x, y }) => new Vector2(x + part * width, y)))
		).flat();
	}
	return undefined;
}

/** Foam whose apertures open where the solved field is dense. */
function modulatedFoam(field: BoneField, chart: PatternChart, design: PatternDesign): Vector2[][] {
	const { columns, rows, left, width, values } = field;
	const peak = Math.max(...values, Number.EPSILON);
	const bay = Math.sqrt(design.bay * chart.floor);
	const { sites, field: area } = relaxedFoam(chart, { ...design, bay });
	const cells = powerCells(sites, area, bay).filter((cell) => cell.length > 0);
	const ribbed = cells.map((ring) => {
		const { x, y } = cellCentroid(ring);
		const along = ((((x - left) / width) % 1) + 1) % 1;
		const rise = Math.max(0, Math.min(0.999, (y - chart.low) / (chart.high - chart.low)));
		const density = values[Math.floor(rise * rows) * columns + Math.floor(along * columns)] / peak;
		return { ring, rib: 1.3 - 0.6 * density };
	});
	return ribbedHoles(ribbed, design.solid, chart);
}
