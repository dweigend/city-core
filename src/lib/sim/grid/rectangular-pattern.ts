/** Shares unit tiles across square and Cartesian lattices. */

import type { Cell } from './cell-frame.ts';
import type { CartesianValues, SquareValues } from './grid-options.ts';
import { latticePattern, tileOrigins } from './lattice-clipping.ts';
import type { Ring, Shape } from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';

/** Clips a rotated rectangular lattice to its district borders. */
export function rectangularPattern(
	values: SquareValues | CartesianValues,
	pool: PointPool,
	shape: Shape
): Cell[] {
	return latticePattern(values, pool, shape, (boundary) => tiles(boundary, values.pattern));
}

function* tiles(boundary: Ring, pattern: string): Generator<Cell> {
	for (const [x, z] of tileOrigins(boundary)) {
		yield {
			key: `${pattern}/${x}/${z}`,
			ring: [
				[x, z],
				[x + 1, z],
				[x + 1, z + 1],
				[x, z + 1]
			]
		};
	}
}
