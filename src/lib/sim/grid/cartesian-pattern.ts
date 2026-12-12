/** Generates rotated rectangular tiles with independent X and Z spacings. */

import { outline, type Pattern } from './border-chain.ts';
import type { Cell } from './cell-frame.ts';
import type { CartesianValues } from './grid-options.ts';
import { latticeLimits, lineCrossings, tileOrigins } from './lattice-clipping.ts';
import type { Point, Ring } from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';
import { mergeSlivers } from './sliver-cleanup.ts';
import { clipTiles } from './tile-clipping.ts';

/** Clips a rotated rectangular lattice with separate X and Z spacings to negotiated borders. */
export function cartesianPattern(
	{ cellSize, cellDepth, rotation }: CartesianValues,
	pool: PointPool
): Pattern {
	const cosine = Math.cos(rotation);
	const sine = Math.sin(rotation);
	function local([x, z]: Point): Point {
		return [(cosine * x + sine * z) / cellSize, (cosine * z - sine * x) / cellDepth];
	}
	function world([u, v]: Point): Point {
		const x = u * cellSize;
		const z = v * cellDepth;
		return pool.weld([cosine * x - sine * z, sine * x + cosine * z]);
	}
	return {
		crossings([start, end]) {
			const [startU, startV] = local(start);
			const [endU, endV] = local(end);
			return [...lineCrossings(startU, endU), ...lineCrossings(startV, endV)];
		},
		fill(loops, chains) {
			if (!loops.length) return [];
			const shape = outline(loops, chains, 'final');
			const cells = clipTiles(tiles(shape.flat().map(local)), shape, pool, world);
			return mergeSlivers(cells, cellSize * cellDepth * latticeLimits.sliverFraction);
		}
	};
}

function* tiles(boundary: Ring): Generator<Cell> {
	for (const [x, z] of tileOrigins(boundary)) {
		yield {
			key: `cartesian/${x}/${z}`,
			ring: [
				[x, z],
				[x + 1, z],
				[x + 1, z + 1],
				[x, z + 1]
			]
		};
	}
}
