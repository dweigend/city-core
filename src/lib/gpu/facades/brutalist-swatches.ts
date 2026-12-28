/** Tileable CPU swatches of the cast-concrete finishes: centered albedo and relief slopes. */

import { rng } from '../../sim/seeded-random.ts';

/** Horizontal repeat of flat panels, in meters. */
export const PANEL_SPAN = 0.9;

/** Length of a formwork board and horizontal repeat of its courses, in meters. */
export const BOARD_SPAN = 2.88;
/** Vertical repeat of eight board courses, in meters. */
export const FORM_SPAN = 0.96;

/** Signal in [-1, 1] at a point of the unit tile; `v` points up. */
export type Swatch = (u: number, v: number) => number;

const LATTICE = 64;
const STONES = 24;
const STRANDS = 4;
const RIBS = 3;
const BOARDS = 8;
/** Half widths of the open joint and of its rounded board edges, in meters. */
const JOINT = 0.007;
const BOARD_EDGE = 0.014;
const lattice = randomTable(LATTICE * LATTICE, 811);
const stones = randomTable(STONES * STONES * 3, 947);
/** Tone, tilt and butt joint of every course. */
const boardDraws = randomTable(BOARDS * 3, 523);

/** Panel joints and formwork tie holes. */
export function smooth(u: number, v: number): number {
	const seam = Math.min(u, 1 - u, Math.abs(v * 2 - Math.round(v * 2)) * 1.8);
	const tie = Math.hypot((u - 0.5) * PANEL_SPAN, (Math.abs(((v * 2) % 1) - 0.5) - 0.28) * 1.7);
	return -Math.max(mark(seam * PANEL_SPAN, 0.008) * 0.72, mark(tie, 0.018) * 0.88);
}

/** Eight courses of sawn boards, each with its own tone, long grain and one staggered butt joint. */
export function boards(u: number, v: number): number {
	const { tone, seam, end } = boardAt(u, v);
	const grain = periodicNoise(u, v, 10, 64) - 0.5;
	const joint = Math.max(mark(Math.abs(seam), JOINT), mark(end, 2 * JOINT));
	return (tone - 0.5) * 0.7 + grain * 0.45 - joint * 0.9;
}

/** Upward slope of slightly tilted boards whose edges round into the joints. */
export function boardRise(u: number, v: number): number {
	const { tilt, seam } = boardAt(u, v);
	return (tilt - 0.5) * 0.5 - Math.sign(seam) * mark(Math.abs(seam), BOARD_EDGE) * 0.75;
}

/** Eight bush-hammered flutes. */
export function hammered(u: number): number {
	return (Math.abs(((u * 8) % 1) - 0.5) * 2 - 0.5) * 0.95;
}

/** Slope across one convex flute, from -1 on its left arris to 1 on its right. */
export function fluteSlope(u: number): number {
	return ((8 * u) % 1) * 2 - 1;
}

/** Basket weave of ribbed strands that darken where they dive under their neighbors. */
export function weave(u: number, v: number): number {
	const upright = isUpright(u, v);
	const across = ((upright ? u : v) * STRANDS * RIBS) % 1;
	const along = ((upright ? v : u) * STRANDS) % 1;
	const ridge = 1 - Math.abs(across - 0.5) * 2;
	return ridge * 0.6 - Math.abs(along * 2 - 1) ** 5 * 0.7;
}

/** Lateral slope of the upright strands; level strands have none. */
export function weaveSlope(u: number, v: number): number {
	return isUpright(u, v) ? ((u * STRANDS * RIBS) % 1) * 2 - 1 : 0;
}

/** Washed pebbles, each with its own tone, in a dark cement matrix. */
export function aggregate(u: number, v: number): number {
	const { distance, tone } = nearestStone(u, v);
	return distance < 1 ? tone * 1.1 - 0.35 - distance ** 4 * 0.3 : -0.7;
}

/** Lateral slope of the domed pebbles. */
export function aggregateSlope(u: number, v: number): number {
	const { distance, offset } = nearestStone(u, v);
	return distance < 1 ? offset : 0;
}

/** Rain streaks that start below each slab edge and fade downward over blotched concrete. */
export function weathering(u: number, v: number): number {
	const run = 0.15 + periodicNoise(u, 0.5, 16, 1) * 0.85;
	const streak = periodicNoise(u, 0.2, 32, 1) * 0.6 + periodicNoise(u, v, 64, 2) * 0.4;
	// Only the wettest columns stain, so slab edges never draw a continuous band.
	const stain = Math.max(0, streak - 0.45) * 2;
	const wet = Math.max(0, 1 - (1 - v) / run);
	const blotch = periodicNoise(u, v, 8, 6) * 0.6 + periodicNoise(u, v, 24, 20) * 0.4;
	return (blotch - 0.5) * 0.7 - stain * wet * 1.3;
}

/** Draws of the board at a point and its distances in meters to the seam, positive above it, and end. */
function boardAt(u: number, v: number) {
	const course = v * BOARDS;
	const at = (Math.floor(course) % BOARDS) * 3;
	const away = Math.abs(u - boardDraws[at + 2]);
	return {
		tone: boardDraws[at],
		tilt: boardDraws[at + 1],
		seam: ((course - Math.round(course)) * FORM_SPAN) / BOARDS,
		end: Math.min(away, 1 - away) * BOARD_SPAN
	};
}

function isUpright(u: number, v: number): boolean {
	return (Math.floor(u * STRANDS) + Math.floor(v * STRANDS)) % 2 === 0;
}

/** Nearest pebble of the jittered grid; `distance` and `offset` count in pebble radii. */
function nearestStone(u: number, v: number): { distance: number; offset: number; tone: number } {
	const [x, y] = [u * STONES, v * STONES];
	const nearest = { distance: Infinity, offset: 0, tone: 0 };
	for (let i = 0; i < 9; i++) {
		const column = Math.floor(x) + (i % 3) - 1;
		const row = Math.floor(y) + Math.floor(i / 3) - 1;
		const at = (wrap(row, STONES) * STONES + wrap(column, STONES)) * 3;
		const tone = stones[at + 2];
		const radius = 0.42 + tone * 0.2;
		const offset = (x - column - 0.25 - stones[at] * 0.5) / radius;
		const distance = Math.hypot(offset, (y - row - 0.25 - stones[at + 1] * 0.5) / radius);
		if (distance < nearest.distance) Object.assign(nearest, { distance, offset, tone });
	}
	return nearest;
}

/** Smoothed value noise in [0, 1] that repeats over the unit tile; at most `LATTICE` cells. */
function periodicNoise(u: number, v: number, columns: number, rows: number): number {
	const [x, y] = [u * columns, v * rows];
	const [column, row] = [Math.floor(x), Math.floor(y)];
	const value = (i: number, j: number) =>
		lattice[wrap(row + j, rows) * LATTICE + wrap(column + i, columns)];
	const across = ease(x - column);
	const lower = value(0, 0) + (value(1, 0) - value(0, 0)) * across;
	const upper = value(0, 1) + (value(1, 1) - value(0, 1)) * across;
	return lower + (upper - lower) * ease(y - row);
}

function ease(t: number): number {
	return t * t * (3 - 2 * t);
}

function wrap(index: number, count: number): number {
	return ((index % count) + count) % count;
}

function randomTable(length: number, seed: number): Float32Array {
	return Float32Array.from({ length }, rng(seed));
}

function mark(distance: number, width: number): number {
	return Math.max(0, 1 - distance / width);
}
