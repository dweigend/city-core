/** Generates periodically staggered rectangular bands along both rotated axes. */

import type { Cell } from './cell-frame.ts';
import type { BandsValues } from './grid-options.ts';
import { latticeOrigins, latticePattern } from './lattice-clipping.ts';
import { bounds, type Ring, type Shape } from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';

/** Clips periodic 0.7 / 1.3 / 1.0 staggered bands to district borders. */
export function bandsPattern(values: BandsValues, pool: PointPool, shape: Shape): Cell[] {
	return latticePattern(values, pool, shape, tiles);
}

/** Length of one complete band cycle in cell widths. */
const BAND_PERIOD = 3;
/** Starts of the staggered intervals in a cycle. */
const BAND_BREAKS = [0, 0.7, 2] as const;
/** Z starts one interval later than X. */
const PHASE_OFFSET = BAND_BREAKS[1];

function band(index: number): number {
	const cycle = Math.floor(index / BAND_BREAKS.length);
	return BAND_PERIOD * cycle + BAND_BREAKS[index - cycle * BAND_BREAKS.length];
}

function bandIndex(value: number): number {
	let index = Math.floor(value / BAND_PERIOD) * BAND_BREAKS.length;
	if (!Number.isSafeInteger(index) || !Number.isSafeInteger(index + BAND_BREAKS.length)) {
		throw new RangeError('Grid lattice must fit safe integer coordinates');
	}
	while (band(index + 1) <= value) index++;
	while (band(index) > value) index--;
	return index;
}

function* tiles(boundary: Ring): Generator<Cell> {
	const { min, max } = bounds(boundary);
	const left = bandIndex(min[0]);
	const right = bandIndex(max[0]) + 1;
	const bottom = bandIndex(min[1] + PHASE_OFFSET) - 1;
	const top = bandIndex(max[1] + PHASE_OFFSET);
	for (const [x, z] of latticeOrigins(left, right, bottom, top)) {
		const startZ = band(z + 1) - PHASE_OFFSET;
		const endZ = band(z + 2) - PHASE_OFFSET;
		const startX = band(x);
		const endX = band(x + 1);
		yield {
			key: `bands/${x}/${z}`,
			ring: [
				[startX, startZ],
				[endX, startZ],
				[endX, endZ],
				[startX, endZ]
			]
		};
	}
}
