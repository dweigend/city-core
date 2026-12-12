/** Divides each axial lattice rhombus along its short diagonal. */

import type { Pattern } from './border-chain.ts';
import type { Cell } from './cell-frame.ts';
import type { TriangleValues } from './grid-options.ts';
import { latticePattern, lineCrossings, tileOrigins } from './lattice-clipping.ts';
import type { Ring } from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';

/** Negotiates the three families of equilateral triangle edges before clipping. */
export function trianglePattern(values: TriangleValues, pool: PointPool): Pattern {
	return latticePattern(values, pool, {
		area: Math.sqrt(3) / 4,
		crossings: ([[x, z], [u, v]]) => [
			...lineCrossings(x, u),
			...lineCrossings(z, v),
			...lineCrossings(x + z, u + v)
		],
		tiles
	});
}

function* tiles(boundary: Ring): Generator<Cell> {
	for (const [x, z] of tileOrigins(boundary)) {
		const key = `triangle/${x}/${z}`;
		yield {
			key: `${key}/0`,
			ring: [
				[x, z],
				[x + 1, z],
				[x, z + 1]
			]
		};
		yield {
			key: `${key}/1`,
			ring: [
				[x + 1, z],
				[x + 1, z + 1],
				[x, z + 1]
			]
		};
	}
}
