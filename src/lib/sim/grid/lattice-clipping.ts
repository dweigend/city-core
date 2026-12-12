/** Clips regular lattice tiles to the negotiated district outline. */

import { outline, type Pattern } from './border-chain.ts';
import type { Cell } from './cell-frame.ts';
import type {
	BandsValues,
	CartesianValues,
	HexValues,
	SquareValues,
	TriangleValues
} from './grid-options.ts';
import { bounds, type Edge, type Point, type Ring, tolerance } from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';
import { mergeSlivers } from './sliver-cleanup.ts';
import { clipTiles } from './tile-clipping.ts';

interface Lattice {
	/** Area of an uncut tile in units of cellSize squared. */
	readonly area: number;
	/** Fractions along an edge in lattice coordinates. */
	crossings(edge: Edge): number[];
	/** Candidate tiles in lattice coordinates with stable integer addresses. */
	tiles(boundary: Ring): Iterable<Cell>;
}

/** Shared safety cap and sliver merge ratio across regular and warped tile grids. */
export const latticeLimits = {
	maxTiles: 20000,
	sliverFraction: 0.25
} as const;

/** Shares the same rotated basis between border negotiation and tile generation. */
export function latticePattern(
	values: SquareValues | CartesianValues | TriangleValues | HexValues | BandsValues,
	pool: PointPool,
	lattice: Lattice
): Pattern {
	const { pattern, cellSize, rotation } = values;
	const cosine = Math.cos(rotation);
	const sine = Math.sin(rotation);
	const skewed = pattern === 'triangle' || pattern === 'hex';
	const skew = skewed ? 0.5 : 0;
	const depth = pattern === 'cartesian' ? values.cellDepth : cellSize;
	const height = skewed ? ROW_HEIGHT * depth : depth;
	function local([x, z]: Point): Point {
		const v = (cosine * z - sine * x) / height;
		return [(cosine * x + sine * z) / cellSize - skew * v, v];
	}
	function world([u, v]: Point): Point {
		const x = cellSize * (u + skew * v);
		const z = height * v;
		return pool.weld([cosine * x - sine * z, sine * x + cosine * z]);
	}
	return {
		crossings: ([start, end]) => lattice.crossings([local(start), local(end)]),
		fill(loops, chains) {
			if (!loops.length) return [];
			const shape = outline(loops, chains, 'final');
			const tiles = lattice.tiles(shape.flat().map(local));
			const cells = clipTiles(tiles, shape, pool, world);
			return mergeSlivers(cells, cellSize * depth * lattice.area * latticeLimits.sliverFraction);
		}
	};
}

/** Visits the integer lines strictly between the two projections of a border. */
export function lineCrossings(start: number, end: number): number[] {
	if (Math.abs(end - start) <= tolerance) return [];
	const first = Math.floor(Math.min(start, end));
	const last = Math.ceil(Math.max(start, end));
	checkLattice([first, last], last - first);
	const stops: number[] = [];
	for (let line = first + 1; line < last; line++) stops.push((line - start) / (end - start));
	return stops;
}

/** Enumerates integer origins whose translated tile bounds overlap the district. */
export function* tileOrigins(boundary: Ring, minimum = 0, maximum = 1): Generator<Point> {
	const { min, max } = bounds(boundary);
	const [left, bottom] = min.map((value) => Math.floor(value - maximum) + 1);
	const [right, top] = max.map((value) => Math.ceil(value - minimum));
	checkLattice([left, right, bottom, top], (right - left) * (top - bottom));
	for (let z = bottom; z < top; z++) {
		for (let x = left; x < right; x++) yield [x, z];
	}
}

/** Enforces safe integer indices and the shared candidate tile budget. */
export function checkLattice(indices: readonly number[], count: number): void {
	if (!indices.every(Number.isSafeInteger))
		throw new RangeError('Grid lattice must fit safe integer coordinates');
	if (count > latticeLimits.maxTiles) throw new RangeError('Increase cellSize for this lattice');
}

const ROW_HEIGHT = Math.sqrt(3) / 2;
