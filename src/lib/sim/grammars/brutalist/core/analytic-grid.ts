/** Fits floor-aligned analytic face grids and packs the hull uniform payload. */

import type { BrutalistParams } from '../brutalist-params.ts';

/** Concrete beside a corner beyond the relief depth, so that recesses of two walls never meet. */
const CORNER_COVER = 0.45;
/** Usable width after leaving concrete at both ends of a recessed wall. */
export function chartWidth(width: number, depth: number): number {
	return width - 2 * (depth + CORNER_COVER);
}

/** Half height of the solid course between two orders, in meters. */
const COURSE = 0.5;
/** Half thickness in meters of the concrete around the largest opening of the sponge. */
const RIB = 0.3;

/** One face kind: opening grid centered on the chart, and the bounds of the chart around it. */
interface FaceGrid {
	readonly cell: readonly [number, number];
	readonly count: readonly [number, number];
	/** Half extents of an opening at the wall plane. */
	readonly half: readonly [number, number];
	readonly depth: number;
	/** Distances from the grid center to the chart sides, its top and its bottom. */
	readonly bounds: readonly [number, number, number];
	/** Spacing of the slab bands. */
	readonly floor: number;
}

/** Whole orders between the base and crown, measured from the foundation. */
export interface OrderRows {
	/** Height of the grid center above the foundation, and of the building top above that center. */
	readonly center: number;
	readonly top: number;
	readonly count: number;
	readonly height: number;
	readonly floor: number;
}

/** Centers whole bays within the usable width of the wall. */
export function wallGrid(
	chart: number,
	{ count, height, top, center, floor }: OrderRows,
	{ bay, solid, depth }: BrutalistParams
): FaceGrid {
	const usable = chartWidth(chart, depth);
	const bays = Math.max(1, Math.round(usable / bay));
	const pitch = usable / bays;
	const tall = 1 - (2 * COURSE) / height;
	const wide = Math.min(0.86, Math.max(0.4, ((1 - solid) / tall) * 1.6));
	return {
		cell: [pitch, height],
		count: [bays, count],
		half: [(pitch * wide) / 2, (height * tall) / 2],
		depth,
		// The rounding stops far below the ground, so that walls meet it at full width.
		bounds: [chart / 2, top, center + 100],
		floor
	};
}

/** One-storey lattice in whole modules of three columns; every third row holds large openings. */
export function spongeGrid(chart: number, rows: OrderRows, design: BrutalistParams): FaceGrid {
	const { cell, count, ...face } = wallGrid(chart, rows, { ...design, bay: 3 * rows.floor });
	const column = cell[0] / 3;
	const half = [column / 2 - RIB, rows.floor / 2 - RIB] as const;
	return { ...face, cell: [column, rows.floor], count: [count[0] * 3, rows.count], half };
}

/** The deck behind the coping is a single wide opening of `parts` cells without slab bands. */
export function roofGrid(width: number, length: number, crown: number, parts: number): FaceGrid {
	const coping = 0.42;
	const parapet = 0.9;
	const half = [width / 2 - coping, length / 2 - coping] as const;
	return {
		cell: [(half[0] * 2) / parts, (half[1] * 2) / parts],
		count: [parts, parts],
		half,
		depth: Math.min(parapet, crown * 0.4),
		bounds: [width / 2, length / 2, length / 2],
		floor: 1e4
	};
}

/**
 * Packs vec4 values: per kind (east-west walls, roof, north-south walls) `cell, count`,
 * `half, depth, floor` and `bounds, 0`; then `grid center, seed`, `corner, fillet, opening radius,
 * splay`, `slab half height, slab setback, gradient, pane fillet` and the `form()` of the field.
 */
export function packSpec(kinds: readonly FaceGrid[], shared: readonly number[][]): Float32Array {
	const faces = kinds.flatMap(({ cell, count, half, depth, floor, bounds }) =>
		[cell, count, half, depth, floor, bounds, 0].flat()
	);
	return Float32Array.of(...faces, ...shared.flat());
}
