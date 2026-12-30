/** Position constraints of hanging strands on flat arrays. Nothing here allocates memory. */

import { HANGING_META_STRIDE, HANGING_NODES } from '../growers/hanging/hanging-types.ts';

const LAST = HANGING_NODES - 1;
/** Smallest distance of a node from the facade in meters. */
const WALL_GAP = 0.07;

/** Copies the node on the parent strand that carries a fork to the root of the fork. */
export function followParent(positions: Float32Array, meta: Float32Array, strand: number): void {
	const row = strand * HANGING_META_STRIDE;
	const parent = meta[row + 12];
	if (parent < 0) return;
	const from = (parent * HANGING_NODES + meta[row + 13]) * 4;
	const to = strand * HANGING_NODES * 4;
	positions[to] = positions[from];
	positions[to + 1] = positions[from + 1];
	positions[to + 2] = positions[from + 2];
}

/** Restores segment lengths and curvature of one strand and keeps it in front of its wall. */
export function projectStrand(
	positions: Float32Array,
	meta: Float32Array,
	strand: number,
	segment: number,
	bend: number
): void {
	const base = strand * HANGING_NODES * 4;
	const row = strand * HANGING_META_STRIDE;
	for (let i = 1; i <= LAST; i++) {
		const at = base + i * 4;
		if (i > 1) straighten(positions, at, i === 2, bend * (1 - (i / LAST) * 0.6));
		restoreLength(positions, at, segment, i === 1);
		clearWall(positions, at, meta, row);
		if (i > 1) clearWall(positions, at - 4, meta, row);
		if (i > 2) clearWall(positions, at - 8, meta, row);
	}
}

/** Pushes one node out of the facade. */
export function clearWall(
	positions: Float32Array,
	at: number,
	meta: Float32Array,
	row: number
): void {
	const x = meta[row + 4];
	const y = meta[row + 5];
	const z = meta[row + 6];
	const distance =
		positions[at] * x + positions[at + 1] * y + positions[at + 2] * z - meta[row + 7];
	if (distance >= WALL_GAP) return;
	const push = WALL_GAP - distance;
	positions[at] += x * push;
	positions[at + 1] += y * push;
	positions[at + 2] += z * push;
}

/** The root node never moves, so its first segment corrects the free end only. */
function restoreLength(
	positions: Float32Array,
	at: number,
	segment: number,
	isRootSegment: boolean
): void {
	const x = positions[at] - positions[at - 4];
	const y = positions[at + 1] - positions[at - 3];
	const z = positions[at + 2] - positions[at - 2];
	const length = Math.max(1e-5, Math.sqrt(x * x + y * y + z * z));
	const correction = ((length - segment) / length) * (isRootSegment ? 1 : 0.5);
	if (!isRootSegment) {
		positions[at - 4] += x * correction;
		positions[at - 3] += y * correction;
		positions[at - 2] += z * correction;
	}
	positions[at] -= x * correction;
	positions[at + 1] -= y * correction;
	positions[at + 2] -= z * correction;
}

/** Reduces the second difference of three neighboring nodes; a pinned first node stays. */
function straighten(positions: Float32Array, end: number, isPinned: boolean, bend: number): void {
	const weight = bend / (isPinned ? 5 : 6);
	for (let i = end; i < end + 3; i++) {
		const correction = (positions[i - 8] - 2 * positions[i - 4] + positions[i]) * weight;
		if (!isPinned) positions[i - 8] -= correction;
		positions[i - 4] += 2 * correction;
		positions[i] -= correction;
	}
}
