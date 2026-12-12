/** Generates periodically staggered rectangular bands along both rotated axes. */

import type { Pattern } from './border-chain.ts';
import type { Cell } from './cell-frame.ts';
import type { BandsValues } from './grid-options.ts';
import { checkLattice, latticePattern } from './lattice-clipping.ts';
import { bounds, type Ring, tolerance } from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';

/** Clips periodic 0.7 / 1.3 / 1.0 staggered bands to negotiated district borders. */
export function bandsPattern(values: BandsValues, pool: PointPool): Pattern {
	return latticePattern(values, pool, {
		area: 1,
		crossings: ([[x, z], [u, v]]) => [
			...bandCrossings(x, u, 0),
			...bandCrossings(z, v, PHASE_OFFSET)
		],
		tiles
	});
}

const BAND_PERIOD = 3;
const BAND_BREAKS = [0, 0.7, 2] as const;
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

function bandCrossings(start: number, end: number, shift: number): number[] {
	const span = end - start;
	if (Math.abs(span) <= tolerance) return [];
	const low = Math.min(start, end) + shift;
	const high = Math.max(start, end) + shift;
	const first = Math.floor(low / BAND_PERIOD) * BAND_BREAKS.length;
	const last = Math.ceil(high / BAND_PERIOD) * BAND_BREAKS.length;
	checkLattice([first, last], last - first);
	const stops: number[] = [];
	for (let index = first; index <= last; index++) {
		const fraction = (band(index) - shift - start) / span;
		if (fraction > 0 && fraction < 1) stops.push(fraction);
	}
	return stops;
}

function* tiles(boundary: Ring): Generator<Cell> {
	const { min, max } = bounds(boundary);
	const left = bandIndex(min[0]);
	const right = bandIndex(max[0]) + 1;
	const bottom = bandIndex(min[1] + PHASE_OFFSET) - 1;
	const top = bandIndex(max[1] + PHASE_OFFSET);
	checkLattice([left, right, bottom, top], (right - left) * (top - bottom));
	for (let z = bottom; z < top; z++) {
		const startZ = band(z + 1) - PHASE_OFFSET;
		const endZ = band(z + 2) - PHASE_OFFSET;
		for (let x = left; x < right; x++) {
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
}
