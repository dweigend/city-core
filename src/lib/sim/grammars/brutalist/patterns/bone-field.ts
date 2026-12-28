/** Solves a stress-aligned reaction on a wall, whose dense stripes become the corridors of a bone. */

import { rng } from '../../../seeded-random.ts';
import { MAX_SAMPLES } from './contour-rings.ts';
import { growStripes } from './gray-scott.ts';
import type { PatternChart } from './pattern-types.ts';
import { stressDirection } from './stress-direction.ts';

/** Wall field without its LOD, because all LODs share one solution. */
export type BoneChart = Omit<PatternChart, 'lod'>;

/** Solved concentration on one part of the wall; wide walls repeat the part. */
export interface BoneField {
	readonly columns: number;
	readonly rows: number;
	readonly parts: number;
	/** Extent of the first part in wall meters. */
	readonly left: number;
	readonly width: number;
	readonly values: Float64Array;
}

/** Raster cells between two start spots; the default bay and storey give cells of about 0.24 m. */
const SPOT_CELLS = 15;
/** Diffusion of U for stripes about nine cells apart, and the least one that still forms them. */
const RATE = 0.12;
const MIN_RATE = 0.045;
const STEPS = 900;
/** Diffusion along the stress line divided by the one across it. */
const STRETCH = 2.2;
/** Share of its lattice place in which a spot may start. */
const JITTER = 0.55;
/** Side of a start spot and least distance between two of them, in raster cells. */
const SPOT = 3;
const MIN_SPACING = 6;

/** Solves the reaction once per wall part, with closed borders except around a drum. */
export function growBone(chart: BoneChart, bay: number): BoneField {
	const { periodic, low, high, seed, floor } = chart;
	const [left, right] = periodic ? [0, chart.width] : [chart.left, chart.right];
	// Stripes grow from one spot per bay and storey, spread evenly even where bays are wide.
	const spacing = Math.sqrt(bay * floor);
	const parts = Math.ceil(((right - left) * SPOT_CELLS) / (spacing * MAX_SAMPLES));
	const width = (right - left) / parts;
	const height = high - low;
	const cell = Math.max(spacing / SPOT_CELLS, height / MAX_SAMPLES);
	const [columns, rows] = [width, height].map((length) =>
		Math.max(SPOT + 3, Math.min(MAX_SAMPLES, Math.round(length / cell)))
	);
	const lattice = [spotCount(width / spacing, columns), spotCount(height / spacing, rows)] as const;
	const spots = startSpots(columns, rows, lattice, seed);
	// Coarser cells on tall walls diffuse less, so that the stripes keep their width in meters.
	const rate = Math.max(MIN_RATE, RATE * (spacing / (cell * SPOT_CELLS)) ** 2);
	const radius = periodic ? width / (2 * Math.PI) : undefined;
	const axis = (column: number, row: number) => {
		const x = ((column + 0.5) / columns) * width;
		return stressDirection({ width, head: height, radius }, x, ((row + 0.5) / rows) * height);
	};
	const field = { columns, rows, periodic, axis, stretch: STRETCH, rate };
	return { columns, rows, parts, left, width, values: growStripes(field, spots, STEPS) };
}

/** Cells of one jittered square spot per lattice place. */
function startSpots(
	columns: number,
	rows: number,
	[across, up]: readonly [number, number],
	seed: number
): number[] {
	return Array.from({ length: across * up }, (_, i) => {
		const place = [i % across, Math.floor(i / across)] as const;
		const draw = rng(seed, `bone/${place.join('/')}`);
		const column = spotStart(place[0], across, columns, draw());
		return spotCells(column, spotStart(place[1], up, rows, draw()), columns);
	}).flat();
}

function spotCount(modules: number, samples: number): number {
	return Math.max(1, Math.min(Math.round(modules), Math.floor(samples / MIN_SPACING)));
}

/** First sample of a jittered spot, one sample away from both borders. */
function spotStart(index: number, count: number, samples: number, draw: number): number {
	const center = ((index + 0.5 + JITTER * (draw - 0.5)) / count) * samples;
	return Math.max(1, Math.min(samples - SPOT - 1, Math.round(center - SPOT / 2)));
}

function spotCells(column: number, row: number, columns: number): number[] {
	return Array.from(
		{ length: SPOT ** 2 },
		(_, i) => (row + Math.floor(i / SPOT)) * columns + column + (i % SPOT)
	);
}
