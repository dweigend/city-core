/** Generates regular hexagons around integer axial centers. */

import type { Cell } from './cell-frame.ts';
import type { HexValues } from './grid-options.ts';
import { latticePattern, tileOrigins } from './lattice-clipping.ts';
import type { Ring, Shape } from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';

/** Clips hexagons at the requested center spacing. */
export function hexPattern(values: HexValues, pool: PointPool, shape: Shape): Cell[] {
	return latticePattern(values, pool, shape, tiles);
}

const OFFSETS: Ring = [
	[1, 1],
	[-1, 2],
	[-2, 1],
	[-1, -1],
	[1, -2],
	[2, -1]
];

function* tiles(boundary: Ring): Generator<Cell> {
	for (const [column, row] of tileOrigins(boundary, -2 / 3, 2 / 3)) {
		const ring = OFFSETS.map(([x, z]) => [column + x / 3, row + z / 3] as const);
		yield { key: `hex/${column}/${row}`, ring };
	}
}
