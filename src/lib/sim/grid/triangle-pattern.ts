/** Divides each axial lattice rhombus along its short diagonal. */

import type { Cell } from './cell-frame.ts';
import type { TriangleValues } from './grid-options.ts';
import { latticePattern, tileOrigins } from './lattice-clipping.ts';
import type { Ring, Shape } from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';

/** Clips equilateral triangles in the axial lattice. */
export function trianglePattern(values: TriangleValues, pool: PointPool, shape: Shape): Cell[] {
	return latticePattern(values, pool, shape, tiles);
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
