/** Clips regular lattice tiles to the negotiated district outline. */

import { outline, type Pattern } from './border-chain.ts';
import type { Cell } from './cell-frame.ts';
import type { HexValues, SquareValues, TriangleValues } from './grid-options.ts';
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

/** Shares the same rotated basis between border negotiation and tile generation. */
export function latticePattern(
	{ pattern, cellSize, rotation }: SquareValues | TriangleValues | HexValues,
	pool: PointPool,
	lattice: Lattice
): Pattern {
	const cosine = Math.cos(rotation);
	const sine = Math.sin(rotation);
	const skew = pattern === 'square' ? 0 : 0.5;
	const height = pattern === 'square' ? 1 : ROW_HEIGHT;
	function local([x, z]: Point): Point {
		const v = (cosine * z - sine * x) / (cellSize * height);
		return [(cosine * x + sine * z) / cellSize - skew * v, v];
	}
	function world([u, v]: Point): Point {
		const x = u + skew * v;
		const z = height * v;
		return pool.weld([cellSize * (cosine * x - sine * z), cellSize * (sine * x + cosine * z)]);
	}
	return {
		crossings: ([start, end]) => lattice.crossings([local(start), local(end)]),
		fill(loops, chains) {
			if (!loops.length) return [];
			const shape = outline(loops, chains, 'final');
			const tiles = lattice.tiles(shape.flat().map(local));
			const cells = clipTiles(tiles, shape, pool, world);
			return mergeSlivers(cells, cellSize ** 2 * lattice.area * SLIVER_FRACTION);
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

const MAX_TILES = 20000;
const SLIVER_FRACTION = 0.25;
const ROW_HEIGHT = Math.sqrt(3) / 2;

function checkLattice(indices: number[], count: number): void {
	if (!indices.every(Number.isSafeInteger))
		throw new RangeError('Grid lattice must fit safe integer coordinates');
	if (count > MAX_TILES) throw new RangeError('Increase cellSize for this lattice');
}
