/** Shares unit tiles across square and Cartesian lattices. */

import type { Pattern } from './border-chain.ts';
import type { Cell } from './cell-frame.ts';
import type { CartesianValues, SquareValues } from './grid-options.ts';
import { latticePattern, lineCrossings, tileOrigins } from './lattice-clipping.ts';
import type { Ring } from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';

/** Clips a rotated rectangular lattice to its negotiated borders. */
export function rectangularPattern(
	values: SquareValues | CartesianValues,
	pool: PointPool
): Pattern {
	return latticePattern(values, pool, {
		area: 1,
		crossings: ([[x, z], [u, v]]) => [...lineCrossings(x, u), ...lineCrossings(z, v)],
		tiles: (boundary) => tiles(boundary, values.pattern)
	});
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
