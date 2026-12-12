/** Generates unit squares along the two integer lattice axes. */

import type { Pattern } from './border-chain.ts';
import type { Cell } from './cell-frame.ts';
import type { SquareValues } from './grid-options.ts';
import { latticePattern, lineCrossings, tileOrigins } from './lattice-clipping.ts';
import type { Ring } from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';

/** Clips a rotated square lattice to its negotiated borders. */
export function squarePattern(values: SquareValues, pool: PointPool): Pattern {
	return latticePattern(values, pool, {
		area: 1,
		crossings: ([[x, z], [u, v]]) => [...lineCrossings(x, u), ...lineCrossings(z, v)],
		tiles
	});
}

function* tiles(boundary: Ring): Generator<Cell> {
	for (const [x, z] of tileOrigins(boundary)) {
		yield {
			key: `square/${x}/${z}`,
			ring: [
				[x, z],
				[x + 1, z],
				[x + 1, z + 1],
				[x, z + 1]
			]
		};
	}
}
