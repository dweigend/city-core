/** Computes local mountain uplift from overlapping ellipses on a signed world lattice. */

import { lerp } from 'three/src/math/MathUtils.js';
import { rng } from '../seeded-random.ts';

/** Cell pitch, center jitter and radius ranges in meters. Peak weights are relief fractions. */
const domes = {
	pitch: 128,
	jitter: 32,
	longRadius: [96, 148],
	shortRadius: [58, 94],
	peak: [0.27, 0.66],
	rotation: Math.PI, // radians over the distinct orientations of an ellipse
	columnSalt: 73856093,
	rowSalt: 19349663 // odd multipliers for signed 32-bit cell keys
} as const;

/** Cell offsets. Maximum reach including jitter is 180 m, below the next ring at 192 m. */
const neighborhood = [
	[-1, -1],
	[-1, 0],
	[-1, 1],
	[0, -1],
	[0, 0],
	[0, 1],
	[1, -1],
	[1, 0],
	[1, 1]
] as const;

/** Sums the contributing domes in relief units at a world position in meters. */
export function massifUplift(seed: number, x: number, z: number): number {
	const nearestX = Math.round(x / domes.pitch);
	const nearestZ = Math.round(z / domes.pitch);
	let total = 0;
	for (const [columnOffset, rowOffset] of neighborhood) {
		total += domeHeight(seed, nearestX + columnOffset, nearestZ + rowOffset, x, z);
	}
	return total;
}

/** Squares the compact support so both elevation and slope vanish at the perimeter. */
function domeHeight(seed: number, column: number, row: number, x: number, z: number): number {
	const { pitch, jitter, columnSalt, rowSalt } = domes;
	const cellSeed = seed + Math.imul(column, columnSalt) + Math.imul(row, rowSalt);
	const draw = rng(cellSeed);
	const localX = x - column * pitch - lerp(-jitter, jitter, draw());
	const localZ = z - row * pitch - lerp(-jitter, jitter, draw());
	const radius = lerp(...domes.longRadius, draw());
	if (localX * localX + localZ * localZ >= radius * radius) return 0;
	const minorRadius = lerp(...domes.shortRadius, draw());
	const angle = domes.rotation * draw();
	const cosine = Math.cos(angle);
	const sine = Math.sin(angle);
	const u = (localX * cosine + localZ * sine) / radius;
	const v = (localZ * cosine - localX * sine) / minorRadius;
	const support = Math.max(0, 1 - u * u - v * v);
	return lerp(...domes.peak, draw()) * (support * support);
}
