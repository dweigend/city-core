/** Solves whole inward steps on a bay and storey lattice and merges them into rectangles. */

import {
	cornerBays,
	joinCorners,
	type StepCell,
	type StepLattice,
	type StepWall
} from './step-lattice.ts';

/** Solved inward steps, one row of `count` bays per storey. */
export interface StepMap extends StepLattice {
	readonly rows: readonly (readonly number[])[];
	/** Uniform step of the base storey and of the crown. */
	readonly foot: number;
	readonly crown: number;
}

/** Bays of equal kind merged into one rectangle; `row` and `bay` are its lowest and first. */
export interface StepRectangle {
	readonly bay: number;
	readonly row: number;
	readonly bays: number;
	readonly rows: number;
}

/** Returns the steps of a storey that suit the merged one below it. */
export type StepFit = (steps: readonly number[], below?: readonly number[]) => readonly number[];

/** Bays that a cantilever may span sideways to its next bearing. */
const MAX_CANTILEVER = 2;

/**
 * Solves one storey after the other: clamps the law to its limits, gives both bays of a corner one
 * step and recedes every bay that would hang without a bearing or touch another one only diagonally.
 *
 * @param law - Wished inward step of a bay; fractions round to the nearest step.
 * @param covered - Whether another tier stands on the crown, which then returns to the wall plane.
 */
export function solveSteps(
	lattice: StepLattice,
	law: (cell: StepCell) => number,
	covered = false
): StepMap {
	const { walls, levels, limits } = lattice;
	const rows: number[][] = [];
	for (let row = 0; row < levels.length - 1; row++) {
		const steps = walls.flatMap((wall) =>
			Array.from({ length: wall.bays }, (_, bay) => {
				const ring = wall.first + bay;
				const step = Math.round(law({ ring, wall, bay, row }));
				return Math.max(0, Math.min(limits[ring], step));
			})
		);
		rows.push(settled(lattice, steps, rows[row - 1]));
	}
	const free = freeBays(walls);
	const exposed = (steps: readonly number[]) => steps.filter((_, i) => free[i]);
	const foot = free.includes(true) ? Math.min(...exposed(rows[0])) : 0;
	const highest = Math.max(0, ...exposed(rows[rows.length - 1]));
	const crown = covered ? 0 : Math.min(highest, ...exposed(limits));
	return { ...lattice, rows, foot, crown };
}

/**
 * Merges equal storeys, then whole groups of `size`, into taller rows for a distant silhouette.
 *
 * @param fit - Joins the storeys that meet anew; by default unsupported bays recede.
 */
export function coarseSteps(
	map: StepMap,
	size: number,
	fit: StepFit = (steps, below) => settled(map, steps.slice(), below)
): StepMap {
	const rows: (readonly number[])[] = [];
	const levels: number[] = [];
	for (let row = 0; row < map.rows.length; row += size) {
		const last = rows[rows.length - 1];
		const steps = fit(map.rows[row], last);
		if (last?.every((step, i) => step === steps[i])) continue;
		rows.push(steps);
		levels.push(map.levels[row]);
	}
	levels.push(map.levels[map.levels.length - 1]);
	return { ...map, rows, levels };
}

/** Covers one wall with maximal rectangles of equal kind, scanning up and along the wall. */
export function stepRectangles(
	bays: number,
	rows: number,
	kind: (bay: number, row: number) => number
): StepRectangle[] {
	const taken = new Uint8Array(bays * rows);
	const found: StepRectangle[] = [];
	for (let i = 0; i < taken.length; i++) {
		if (taken[i]) continue;
		const row = Math.floor(i / bays);
		const bay = i % bays;
		const free = (x: number, y: number) => !taken[y * bays + x] && kind(x, y) === kind(bay, row);
		let end = bay + 1;
		while (end < bays && free(end, row)) end++;
		const span = Array.from({ length: end - bay }, (_, j) => bay + j);
		let top = row + 1;
		while (top < rows && span.every((x) => free(x, top))) top++;
		for (let y = row; y < top; y++) taken.fill(1, y * bays + bay, y * bays + end);
		found.push({ bay, row, bays: end - bay, rows: top - row });
	}
	return found;
}

function freeBays(walls: readonly StepWall[]): boolean[] {
	return walls.flatMap(({ frame, bays }) => Array<boolean>(bays).fill(!frame.party));
}

/** Joins the corners of a storey and supports it on the one below; steps only ever grow. */
function settled(lattice: StepLattice, steps: number[], below?: readonly number[]): number[] {
	const free = freeBays(lattice.walls);
	const pairs = cornerBays(lattice);
	do joinCorners(steps, pairs, Math.max);
	while (below && recede(steps, below, free));
	return steps;
}

/**
 * Moves unsupported bays inward and reports whether any moved. One step cantilevers on its own; a
 * deeper one needs a bearing bay close by. Two bays must also not meet in a mere diagonal edge.
 */
function recede(steps: number[], below: readonly number[], free: readonly boolean[]): boolean {
	const before = steps.slice();
	for (const [i, step] of steps.entries()) {
		if (below[i] - step > 1 && !bears(steps, below, free, i)) steps[i] = below[i];
	}
	for (let i = 0; i < steps.length; i++) {
		const j = (i + 1) % steps.length;
		if (!free[i] || !free[j]) continue;
		const left = Math.min(below[i], steps[j]);
		if (Math.max(steps[i], below[j]) < left) steps[i] = left;
		const right = Math.min(below[j], steps[i]);
		if (Math.max(steps[j], below[i]) < right) steps[j] = right;
	}
	return steps.some((step, i) => step !== before[i]);
}

function bears(
	steps: readonly number[],
	below: readonly number[],
	free: readonly boolean[],
	index: number
): boolean {
	return [-1, 1].some((side) => {
		for (let i = 1; i <= MAX_CANTILEVER; i++) {
			const j = (index + side * i + steps.length) % steps.length;
			if (!free[j] || steps[j] > steps[index]) return false;
			if (steps[j] >= below[j]) return true;
		}
		return false;
	});
}
