/** Fits pillow samples, storey windows and pillow rows of a fabric-formed wall to the mesh budget. */

import type { FacadeLod } from '../../facade/facade-types.ts';
import type { FoldBounds } from '../core/brutalist-frame.ts';
import type { TierDesign } from '../core/brutalist-tier.ts';
import { type PillowShape, pillowShape } from './fabric-membrane.ts';

/** Elevation range in meters. */
export interface Course {
	readonly low: number;
	readonly high: number;
}

/** Shared course lines of all walls. */
export interface FabricRows {
	/** Segments across one pillow. */
	readonly samples: number;
	/** Ascending elevations; pillow and window edges are always among them. */
	readonly rows: readonly number[];
	/** Pillows from bottom to top without gaps. */
	readonly pillows: readonly Course[];
	readonly windows: readonly Course[];
}

/** Depth of the ties in meters and the seed of all pillows. */
export interface FabricCast {
	readonly depth: number;
	readonly seed: number;
}

/** Number of pillows and window slots around the whole tier. */
interface FabricSpread {
	readonly pillows: number;
	readonly slots: number;
}

/** Pillow samples and storey stride between glazed floors, from the richest fit down, per LOD. */
const FITS = [
	[
		[8, 1],
		[6, 1],
		[4, 1],
		[3, 1],
		[2, 1],
		[2, 2],
		[2, 3]
	],
	[
		[4, 1],
		[3, 1],
		[2, 1],
		[2, 2],
		[2, 4],
		[2, 6]
	],
	[[1, 1]]
] as const;
/** Closest distance of a free sample to a window edge, as a share of the sample spacing. */
const CLEAR = 0.4;
/** Fewest samples across a pillow that show an anchor. */
const ANCHOR_SAMPLES = 4;
/** Lowest pillow in storeys. */
const MIN_PILLOW = 0.4;
/** Level courses of the base, soffit and crown. */
const LEVEL_COURSES = [10, 9] as const;
/** Vertices and triangles reserved for the ground, roof deck and cores. */
const SHELL = 900;

/** Plans the richest rows whose estimated mesh fits the tier. */
export function fabricRows(
	bounds: FoldBounds,
	design: TierDesign,
	lod: Exclude<FacadeLod, 2>,
	spread: FabricSpread
): FabricRows {
	const [vertexCap, triangleCap] = design.limits;
	let plan: FabricRows = { samples: 1, rows: [], pillows: [], windows: [] };
	for (const [samples, storeys] of FITS[lod]) {
		plan = planRows(bounds, design.order, samples, storeys);
		const { vertices, triangles } = fabricCost(plan, spread, LEVEL_COURSES[lod]);
		if (vertices <= vertexCap && triangles <= triangleCap) break;
	}
	return plan;
}

/** Form of the pillow that spans one course of a bay. */
export function courseShape(
	{ pillows, samples }: FabricRows,
	{ low }: Course,
	seed: number,
	wall: string,
	bay: number
): PillowShape {
	const course = pillows.findIndex((pillow) => pillow.low === low);
	return pillowShape(seed, `${wall}/${bay}/${course}`, samples >= ANCHOR_SAMPLES);
}

function planRows(bounds: FoldBounds, order: number, samples: number, storeys: number): FabricRows {
	const pillows = pillowCourses(bounds, order * storeys);
	const windows = windowCourses(bounds, storeys);
	const lines = windows.flatMap(({ low, high }) => [low, high]);
	const free = pillows.flatMap(({ low, high }) => {
		const step = (high - low) / samples;
		return Array.from({ length: samples - 1 }, (_, i) => low + (i + 1) * step).filter((y) =>
			lines.every((line) => Math.abs(line - y) > step * CLEAR)
		);
	});
	const ends = [bounds.base, ...pillows.map(({ high }) => high)];
	const rows = [...ends, ...lines, ...free].sort((a, b) => a - b);
	return { samples, rows, pillows, windows };
}

/** Splits the wall at every giant order; a short remainder at either end joins its neighbor. */
function pillowCourses({ base, head, floor, datum }: FoldBounds, order: number): Course[] {
	const first = Math.floor((base - datum) / floor + 1e-8);
	const seams = [base];
	for (let level = first + order; ; level += order) {
		const y = datum + level * floor;
		if (y > head - floor * MIN_PILLOW) break;
		if (y > base + floor * MIN_PILLOW) seams.push(y);
	}
	return seams.map((low, i) => ({ low, high: seams[i + 1] ?? head }));
}

function windowCourses({ base, head, floor, datum }: FoldBounds, stride: number): Course[] {
	const margin = Math.min(0.185, floor * 0.12);
	const windows: Course[] = [];
	for (let level = Math.floor((base - datum) / floor + 1e-8); ; level += stride) {
		const low = Math.max(base, datum + level * floor) + margin;
		if (low >= head - margin) return windows;
		const high = Math.min(head, datum + (level + 1) * floor) - margin;
		if (high - low >= Math.min(0.6, floor * 0.36)) windows.push({ low, high });
	}
}

function fabricCost(
	{ samples, rows, pillows, windows }: FabricRows,
	spread: FabricSpread,
	courses: number
): { vertices: number; triangles: number } {
	const bands = rows.length - 1;
	const panels = spread.pillows * (samples + 1) * (bands + pillows.length);
	const jambs = spread.slots * (6 * bands + 22 * windows.length);
	const level = courses * (spread.pillows * samples + spread.slots);
	return {
		vertices: SHELL + panels + jambs + 4 * level,
		triangles:
			SHELL +
			2 * spread.pillows * samples * bands +
			spread.slots * (2 * bands + 10 * windows.length) +
			2 * level
	};
}
