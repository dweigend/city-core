/** Shapes long upland ridges on a level datum independent of the river's longitudinal grade. */

import { rng } from '../seeded-random.ts';
import { simplex2d } from './noise-simplex-2d.ts';

/** Wavelengths and lateral displacement in meters, heights as fractions of relief. */
const ranges = {
	strike: 2400,
	cross: 900,
	warp: 420,
	displacement: 98,
	swell: 810,
	plateau: 0.79,
	crestGain: 0.28,
	swellGain: 0.11
} as const;

/** Rotates the rock strike once per seed and bends its ridgelines across the grain. */
export function massifUplift(seed: number): (x: number, z: number) => number {
	const bearing = Math.PI * rng(seed, 'strike')();
	const cosine = Math.cos(bearing);
	const sine = Math.sin(bearing);
	const noise = simplex2d(seed);
	const { strike, cross, warp, displacement, swell, plateau, crestGain, swellGain } = ranges;
	return (x, z) => {
		const along = x * cosine + z * sine;
		const across = z * cosine - x * sine + displacement * noise(x / warp, z / warp);
		const crest = 1 - Math.abs(noise(along / strike, across / cross));
		return plateau + crestGain * crest * crest + swellGain * noise(x / swell, z / swell);
	};
}
