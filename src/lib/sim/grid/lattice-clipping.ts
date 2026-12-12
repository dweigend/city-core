/** Clips regular lattice tiles to the district outline. */

import type { Cell } from './cell-frame.ts';
import type {
	BandsValues,
	CartesianValues,
	HexValues,
	SquareValues,
	TriangleValues
} from './grid-options.ts';
import { bounds, type Point, type Ring, type Shape } from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';
import { clipTiles } from './tile-clipping.ts';

const MAX_TILES = 20000;

/** Generates tiles in the local basis and clips them in district coordinates. */
export function latticePattern(
	values: SquareValues | CartesianValues | TriangleValues | HexValues | BandsValues,
	pool: PointPool,
	shape: Shape,
	tiles: (boundary: Ring) => Iterable<Cell>
): Cell[] {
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
	return clipTiles(tiles(shape.flat().map(local)), shape, pool, world);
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
	if (count > MAX_TILES) throw new RangeError('Increase cellSize for this lattice');
}

const ROW_HEIGHT = Math.sqrt(3) / 2;
