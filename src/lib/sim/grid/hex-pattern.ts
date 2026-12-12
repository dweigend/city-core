/** Generates regular hexagons around integer axial centers. */

import type { Pattern } from './border-chain.ts';
import type { Cell } from './cell-frame.ts';
import type { HexValues } from './grid-options.ts';
import { latticePattern, lineCrossings, tileOrigins } from './lattice-clipping.ts';
import { type Edge, mix, type Ring, tolerance } from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';

/** Negotiates finite hexagon edges at the requested center spacing. */
export function hexPattern(values: HexValues, pool: PointPool): Pattern {
	return latticePattern(values, pool, { area: Math.sqrt(3) / 2, crossings, tiles });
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

function crossings([[x, z], [u, v]]: Edge): number[] {
	// Rotate the axial coordinates in 60-degree steps to visit each edge direction once.
	return [
		...verticalStops([
			[x, z],
			[u, v]
		]),
		...verticalStops([
			[-z, x + z],
			[-v, u + v]
		]),
		...verticalStops([
			[-x - z, x],
			[-u - v, u]
		])
	];
}

function verticalStops([start, end]: Edge): number[] {
	const first = 2 * start[0] + start[1];
	const last = 2 * end[0] + end[1];
	return lineCrossings(first, last).filter((fraction) => {
		const [column, row] = mix(start, end, fraction);
		const line = Math.round(2 * column + row);
		const nearest = Math.round(row);
		// In doubled columns a center and its row have equal parity. Its walls are one column away.
		return (line - nearest) % 2 !== 0 && Math.abs(row - nearest) <= 1 / 3 + tolerance;
	});
}
