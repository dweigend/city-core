/** Free rectangles on the roof for plant rooms, and distances of pipes to them. */

import type { Vec2 } from '../../../ports.ts';
import { clipLine } from './slab-clip.ts';
import type { TubeTier, TubeWall } from './tube-types.ts';
import { toLocal, toPlan } from './wall-frame.ts';
import { roofDepth } from './wall-rays.ts';

/** Rectangle on the roof in the frame of its host wall; `z1` is the edge next to that wall. */
export interface RoofField {
	readonly wall: TubeWall;
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
}

/** Half extents of a rectangle in meters. */
type Half = readonly [x: number, z: number];

/** Step by which a rectangle grows in meters. */
const GROWTH = 0.25;
const GROWTH_STEPS: readonly Half[] = [
	[GROWTH, GROWTH],
	[GROWTH, 0],
	[0, GROWTH]
];
const MIN_HALF = 1.25;
const MAX_HALF = 24;
/** Factor by which a later rectangle must be larger to replace an earlier one. */
const MIN_GAIN = 1.05;

/** Largest rectangle found that keeps `margin` meters clear of all walls; `undefined` if none. */
export function roofField(tier: TubeTier, margin: number): RoofField | undefined {
	const wall = widestWall(tier);
	if (!wall || tier.isCovered) return undefined;
	const ring = tier.volume.ring.map((point) => toLocal(wall, point));
	let best: RoofField | undefined;
	let bestArea = 0;
	for (const [x, z] of fieldCenters(tier, wall, ring)) {
		const half = growField(ring, [x, z], margin);
		const area = half[0] * half[1];
		if (Math.min(...half) < MIN_HALF || area < bestArea * MIN_GAIN) continue;
		bestArea = area;
		best = { wall, x0: x - half[0], x1: x + half[0], z0: z - half[1], z1: z + half[1] };
	}
	return best;
}

/** Widest dressed wall of a tier. */
export function widestWall({ dressed }: TubeTier): TubeWall | undefined {
	return dressed.toSorted((a, b) => b.width - a.width)[0];
}

/** Distance from a wall point straight over the roof to a field, or `undefined` for a miss. */
export function fieldDistance(field: RoofField, wall: TubeWall, x: number): number | undefined {
	const [px, pz] = toLocal(field.wall, toPlan(wall, [x, 0]));
	const [qx, qz] = toLocal(field.wall, toPlan(wall, [x, -1]));
	const [near, far] = clipLine(
		[
			[px, qx - px, field.x0, field.x1],
			[pz, qz - pz, field.z0, field.z1]
		],
		Infinity
	);
	return near > 0 && near < far ? near : undefined;
}

/** Centroid of the ring and points halfway between opposite walls. */
function fieldCenters(tier: TubeTier, host: TubeWall, ring: readonly Vec2[]): Vec2[] {
	const middles = tier.dressed.map((wall): Vec2 => {
		const depth = roofDepth(tier, wall, wall.width / 2);
		const z = Number.isFinite(depth) ? -depth / 2 : 0;
		return toLocal(host, toPlan(wall, [wall.width / 2, z]));
	});
	return [centroid(ring), ...middles].filter((point) => isInside(ring, point));
}

/** Grows a rectangle evenly first and then along each axis. */
function growField(ring: readonly Vec2[], center: Vec2, margin: number): Half {
	let half: Half = [0, 0];
	for (const [dx, dz] of GROWTH_STEPS) {
		const grown = (): Half => [half[0] + dx, half[1] + dz];
		const fits = ([x, z]: Half) => isClear(ring, center, [x + margin, z + margin]);
		while (half[0] + half[1] < MAX_HALF * 2 && fits(grown())) half = grown();
	}
	return half;
}

/** Whether no ring edge enters the rectangle around an inner point. */
function isClear(ring: readonly Vec2[], [cx, cz]: Vec2, [hx, hz]: Half): boolean {
	return ring.every(([ax, az], i) => {
		const [bx, bz] = ring[(i + 1) % ring.length];
		const [near, far] = clipLine(
			[
				[ax - cx, bx - ax, -hx, hx],
				[az - cz, bz - az, -hz, hz]
			],
			1
		);
		return near >= far;
	});
}

function centroid(ring: readonly Vec2[]): Vec2 {
	let [area, x, z] = [0, 0, 0];
	ring.forEach(([ax, az], i) => {
		const [bx, bz] = ring[(i + 1) % ring.length];
		const cross = ax * bz - bx * az;
		area += cross;
		x += (ax + bx) * cross;
		z += (az + bz) * cross;
	});
	return [x / (3 * area), z / (3 * area)];
}

function isInside(ring: readonly Vec2[], [x, z]: Vec2): boolean {
	let isIn = false;
	ring.forEach(([ax, az], i) => {
		const [bx, bz] = ring[(i + 1) % ring.length];
		if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) isIn = !isIn;
	});
	return isIn;
}
