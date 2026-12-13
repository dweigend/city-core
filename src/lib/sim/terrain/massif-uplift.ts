/** Computes local mountain uplift from overlapping ellipses on a signed world lattice. */

import { lerp } from 'three/src/math/MathUtils.js';
import { hashSeed } from '../seeded-random.ts';

/** Cell pitch, center jitter and radius ranges in meters. Peak weights are relief fractions. */
const domes = {
	pitch: 128,
	jitter: 32,
	longRadius: [96, 148],
	shortRadius: [58, 94],
	peak: [0.27, 0.66],
	rotation: Math.PI, // radians over the distinct orientations of an ellipse
	seedRange: 2 ** 32,
	cacheCells: 4096, // bounds memory even when sampling widely separated world positions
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

/** Reuses deterministic cell geometry across neighboring vertices and wall probes. */
export function massifUplift(seed: number): (x: number, z: number) => number {
	const cells = new Map<number, ReturnType<typeof domeShape>>();
	function cellShape(key: number) {
		const cached = cells.get(key);
		if (cached) return cached;
		if (cells.size === domes.cacheCells) cells.clear();
		const shape = domeShape(key);
		cells.set(key, shape);
		return shape;
	}
	return (x, z) => {
		const { pitch, columnSalt, rowSalt } = domes;
		const nearestX = Math.round(x / pitch);
		const nearestZ = Math.round(z / pitch);
		let total = 0;
		for (const [columnOffset, rowOffset] of neighborhood) {
			const column = nearestX + columnOffset;
			const row = nearestZ + rowOffset;
			const key = seed + Math.imul(column, columnSalt) + Math.imul(row, rowSalt);
			total += domeHeight(cellShape(key), x - column * pitch, z - row * pitch);
		}
		return total;
	};
}

/** Uses a separate unsigned hash for each cell parameter, independent of evaluation order. */
function fraction(seed: number, key: string): number {
	return hashSeed(seed, 'massif', key) / domes.seedRange;
}

/** Defines a rotated ellipse relative to its cell center in meters. */
function domeShape(seed: number) {
	const { jitter } = domes;
	const angle = domes.rotation * fraction(seed, 'rotation');
	return {
		offsetX: lerp(-jitter, jitter, fraction(seed, 'x')),
		offsetZ: lerp(-jitter, jitter, fraction(seed, 'z')),
		radius: lerp(...domes.longRadius, fraction(seed, 'long')),
		minorRadius: lerp(...domes.shortRadius, fraction(seed, 'short')),
		peak: lerp(...domes.peak, fraction(seed, 'peak')),
		cosine: Math.cos(angle),
		sine: Math.sin(angle)
	} as const;
}

/** Squares the compact support so both elevation and slope vanish at the perimeter. */
function domeHeight(shape: ReturnType<typeof domeShape>, x: number, z: number): number {
	const { radius, minorRadius, cosine, sine } = shape;
	const localX = x - shape.offsetX;
	const localZ = z - shape.offsetZ;
	if (localX * localX + localZ * localZ >= radius * radius) return 0;
	const u = (localX * cosine + localZ * sine) / radius;
	const v = (localZ * cosine - localX * sine) / minorRadius;
	const support = Math.max(0, 1 - u * u - v * v);
	return shape.peak * (support * support);
}
