/** Places the weighted sites whose power cells give a wall its foam. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { rng } from '../../../seeded-random.ts';
import type { ChartRect } from '../core/brutalist-frame.ts';
import { cellCentroid } from '../core/convex-cell.ts';
import type { PatternChart, PatternDesign } from './pattern-types.ts';
import { type PowerSite, powerCells } from './power-cells.ts';

/** Sites and the part of the wall chart that their cells fill. */
interface FoamField {
	readonly sites: readonly PowerSite[];
	readonly field: ChartRect;
}

/** Disorder of seeded sites. */
export interface FoamLaw {
	/** Share of its lattice cell in which a seeded site may lie. */
	readonly jitter: number;
	/** Spread of the site weights in squared bays, before the gradient grades it. */
	readonly spread: number;
	/** Rounds that move every site to the center of its cell. */
	readonly passes: number;
}

const FOAM: FoamLaw = { jitter: 0.7, spread: 0.4, passes: 2 };
/** Bays repeated beyond the seam of a drum, enough for both passes and the final cells. */
const SEAM_BAYS = 4;

/**
 * A15 crystal of the Weaire–Phelan foam in half periods: two dodecahedra, then six tetradecahedra.
 * The added weight of the dodecahedra, in squared half periods, makes all eight volumes equal.
 */
const A15_SITES = [
	[0, 0, 0],
	[1, 1, 1],
	[0.5, 0, 1],
	[1.5, 0, 1],
	[1, 0.5, 0],
	[1, 1.5, 0],
	[0, 1, 0.5],
	[0, 1, 1.5]
] as const;
const DODECAHEDRON_WEIGHT = 0.00992105;
/** Turn of the crystal against the wall in radians, so that its section does not repeat. */
const CRYSTAL_TURN = 0.39;
/** Farthest point of the crystal from its nearest site, in half periods. */
const CRYSTAL_REACH = Math.sqrt(1.5);

/**
 * Seeds one site per bay square and relaxes the sites toward the centers of their cells. A positive
 * `gradient` spreads the weights more toward the crown, a negative one toward the ground.
 */
export function relaxedFoam(
	chart: PatternChart,
	design: PatternDesign,
	law: FoamLaw = FOAM
): FoamField {
	const { width, periodic } = chart;
	const wall = periodic ? { ...chart, left: 0, right: width } : chart;
	const seam = periodic ? Math.min(SEAM_BAYS * design.bay, width) : 0;
	const field = { ...wall, left: wall.left - seam, right: wall.right + seam };
	let sites = seededSites(wall, design, law);
	for (let pass = 0; pass < law.passes; pass++) {
		const cells = powerCells(aroundSeam(sites, width, field), field, design.bay);
		sites = sites.map(({ point, weight }, i) => ({
			point: cells[i].length > 0 ? cellCentroid(cells[i]) : point,
			weight
		}));
	}
	return { sites: aroundSeam(sites, width, field), field };
}

function seededSites(
	{ left, right, low, high, seed }: PatternChart,
	{ bay, gradient }: PatternDesign,
	{ jitter, spread: disorder }: FoamLaw
): PowerSite[] {
	const columns = Math.max(1, Math.round((right - left) / bay));
	const rows = Math.max(1, Math.round((high - low) / bay));
	return Array.from({ length: columns * rows }, (_, i) => {
		const column = i % columns;
		const row = Math.floor(i / columns);
		const draw = rng(seed, `foam/${column}/${row}`);
		const along = (column + 0.5 + jitter * (draw() - 0.5)) / columns;
		const rise = (row + 0.5 + jitter * (draw() - 0.5)) / rows;
		const spread = disorder * bay ** 2 * (1 + gradient * (2 * rise - 1));
		const point = new Vector2(left + along * (right - left), low + rise * (high - low));
		return { point, weight: spread * (draw() - 0.5) };
	});
}

/** Adds the copies of drum sites that lie beside the seam; the given sites stay first. */
function aroundSeam(
	sites: readonly PowerSite[],
	turn: number,
	{ left, right }: ChartRect
): readonly PowerSite[] {
	const copies = [-turn, turn].flatMap((shift) =>
		sites.map(({ point, weight }) => ({ point: new Vector2(point.x + shift, point.y), weight }))
	);
	return [...sites, ...copies.filter(({ point }) => point.x > left && point.x < right)];
}

/**
 * Slices the A15 crystal by the wall plane: a site at distance `d` keeps its foot point and loses
 * `d²` of its weight. One bay is half a period and the seed shifts the crystal.
 */
export function crystalFoam(chart: PatternChart, { bay }: PatternDesign): FoamField {
	// Whole cells reach over the border, so that the wall cuts apertures instead of narrow cells.
	const margin = CRYSTAL_REACH * bay;
	const field = {
		left: chart.left - margin,
		right: chart.right + margin,
		low: chart.low - margin,
		high: chart.high + margin
	};
	const draw = rng(chart.seed, 'crystal');
	const [along, up, away] = [draw() * 2, draw() * 2, draw() * 2];
	const left = field.left / bay - CRYSTAL_REACH;
	const right = field.right / bay + CRYSTAL_REACH;
	const low = field.low / bay - CRYSTAL_REACH;
	const high = field.high / bay + CRYSTAL_REACH;
	const sites = crystalColumns(left, right, along, away).flatMap(({ x, y, weight }) =>
		periodicStations(y + up, low, high).map((station) => ({
			point: new Vector2(x, station).multiplyScalar(bay),
			weight: weight * bay ** 2
		}))
	);
	return { sites, field };
}

/** Upright rows of equal sites whose cells can meet the wall plane, in half periods. */
function crystalColumns(
	left: number,
	right: number,
	shiftX: number,
	shiftZ: number
): { x: number; y: number; weight: number }[] {
	const cosine = Math.cos(CRYSTAL_TURN);
	const sine = Math.sin(CRYSTAL_TURN);
	const reach = CRYSTAL_REACH;
	return A15_SITES.flatMap(([siteX, y, siteZ], type) => {
		const own = type < 2 ? DODECAHEDRON_WEIGHT : 0;
		const depths = periodicStations(
			siteZ + shiftZ,
			left * sine - reach * cosine,
			right * sine + reach * cosine
		);
		return periodicStations(
			siteX + shiftX,
			left * cosine - reach * sine,
			right * cosine + reach * sine
		).flatMap((x) =>
			depths
				.map((z) => ({ x: x * cosine + z * sine, away: z * cosine - x * sine }))
				.filter(({ x, away }) => x > left && x < right && Math.abs(away) < reach)
				.map(({ x, away }) => ({ x, y, weight: own - away ** 2 }))
		);
	});
}

/** Repeats of a station in one crystal period between two limits, in half periods. */
function periodicStations(station: number, from: number, to: number): number[] {
	const first = Math.ceil((from - station) / 2);
	const last = Math.floor((to - station) / 2);
	return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => station + 2 * (first + i));
}
