/** Places tree pits along open ground walls and leans each tree away from the facades around it. */

import { hashSeed } from '../../seeded-random.ts';
import { ringDistance } from '../contracts/ring-geometry.ts';
import {
	type Occluder,
	surfaceToWorld,
	type TreeSlot,
	type WallSurface
} from '../contracts/surfaces.ts';

/** Distance in meters between a facade or the steps at its foot and the row of trees. */
const FACADE_DISTANCE = 4.6;
/** Wall length in meters that one tree serves. */
const TREE_PITCH = 8.5;
const MIN_WALL = 5;
/** Smallest distance in meters between a trunk and any building. */
const BUILDING_GAP = 3;
const TREE_GAP = 7;
const PIT_RADIUS = 0.95;
/** Tree sizes that leave the facade readable. */
const SCALE = { from: 0.7, to: 0.86 } as const;
/** Reach in meters and strength of the lean away from a facade. */
const LEAN = { reach: 6.5, weight: 0.65, max: 0.45 } as const;

/** Tree slots in stable wall order; a slot that is blocked or too close to another stays empty. */
export function treeSlots(
	walls: readonly WallSurface[],
	occluders: readonly Occluder[],
	seed: number
): TreeSlot[] {
	const slots: TreeSlot[] = [];
	const candidates = walls
		.filter((wall) => wall.width >= MIN_WALL && isOnGround(wall, occluders))
		.flatMap((wall) => slotsAlong(wall, seed));
	for (const slot of candidates) {
		if (isFree(slot, occluders, slots)) slots.push({ ...slot, lean: leanOf(slot, walls) });
	}
	return slots;
}

function slotsAlong(wall: WallSurface, seed: number): TreeSlot[] {
	const count = Math.max(1, Math.floor(wall.width / TREE_PITCH));
	return Array.from({ length: count }, (_, i) => slotAt(wall, i, count, seed));
}

function slotAt(wall: WallSurface, index: number, count: number, seed: number): TreeSlot {
	const key = `${wall.key}/tree-${index}`;
	const share = (hashSeed(seed, 'tree-slot', key) % 1000) / 1000;
	const u = ((index + 0.35 + 0.3 * share) / count) * wall.width;
	return {
		key,
		position: surfaceToWorld(wall, u, 0, wall.footing + FACADE_DISTANCE),
		pitRadius: PIT_RADIUS,
		scale: SCALE.from + (SCALE.to - SCALE.from) * share,
		lean: [0, 0]
	};
}

function isOnGround({ building, origin }: WallSurface, occluders: readonly Occluder[]): boolean {
	return !occluders.some((tier) => tier.building === building && tier.bottomY < origin[1] - 0.5);
}

/** True at a distance from all buildings and all trees that are already placed. */
export function isFree(
	{ position: [x, , z] }: TreeSlot,
	occluders: readonly Occluder[],
	trees: readonly TreeSlot[]
): boolean {
	return (
		trees.every(({ position }) => Math.hypot(position[0] - x, position[2] - z) >= TREE_GAP) &&
		occluders.every(({ ring }) => ringDistance(ring, x, z) >= BUILDING_GAP)
	);
}

function leanOf({ position }: TreeSlot, walls: readonly WallSurface[]): TreeSlot['lean'] {
	let x = 0;
	let z = 0;
	for (const { origin, u, w, width } of walls) {
		const [dx, dz] = [position[0] - origin[0], position[2] - origin[2]];
		const along = dx * u[0] + dz * u[2];
		const away = dx * w[0] + dz * w[2];
		if (along < -1.5 || along > width + 1.5 || away <= 0.2 || away >= LEAN.reach) continue;
		const weight = (1 - away / LEAN.reach) * LEAN.weight;
		x += w[0] * weight;
		z += w[2] * weight;
	}
	const limit = Math.min(1, LEAN.max / Math.max(1e-4, Math.hypot(x, z)));
	return [x * limit, z * limit];
}
