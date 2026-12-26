/** Tiles a wall field with the rhombs dual to a de Bruijn multigrid of four or five line families. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { rng } from '../../../seeded-random.ts';
import type { ChartRect } from '../brutalist-frame.ts';

/** One tile in wall meters. */
export interface Rhomb {
	/** Grid address and both line families, which stay the same when the field grows (A6). */
	readonly key: string;
	/** Four counterclockwise corners. */
	readonly corners: Vector2[];
}

/** Parallel grid lines `direction · point + phase = integer` in units of the tile edge. */
interface LineFamily {
	readonly direction: Vector2;
	readonly phase: number;
}

/** Crossing point of two lines in the grid plane and its address, one integer per family. */
interface Crossing {
	readonly point: Vector2;
	readonly address: number[];
}

/**
 * Returns every rhomb whose bounding box overlaps the field, unclipped: Penrose P3 tiles for five
 * directions, squares and 45° rhombs (Ammann–Beenker) for four.
 *
 * @source https://doi.org/10.1016/1385-7258(81)90016-0 (equations 4.1–4.5 and 5.1); four directions: Beenker, EUT Report 82-WSK-04 (1982)
 * Adapted from city-reference/grid-dual-multigrid.ts.
 */
// deviation: draws the phases from a seed. Three lines then never share a crossing in practice, so
// the rule for singular grids is left out.
export function multigridRhombs(
	{ left, right, low, high }: ChartRect,
	directions: 4 | 5,
	edge: number,
	seed: number
): Rhomb[] {
	const target = { left: left / edge, right: right / edge, low: low / edge, high: high / edge };
	const grid = lineFamilies(directions, seed);
	const region = crossingRegion(grid, target);
	return grid.flatMap((_, first) =>
		grid.slice(first + 1).flatMap((_, i) => {
			const second = first + 1 + i;
			return crossings(grid, first, second, region)
				.map(({ address }) => dualRhomb(grid, address, first, second))
				.filter(({ corners }) => overlaps(corners, target))
				.map(({ key, corners }) => ({
					key,
					corners: corners.map((corner) => corner.multiplyScalar(edge))
				}));
		})
	);
}

/** Draws one phase per family; five phases sum to zero, as the Penrose tiling requires. */
function lineFamilies(directions: 4 | 5, seed: number): LineFamily[] {
	const draw = rng(seed, 'phases');
	const phases = Array.from({ length: 4 }, () => draw() - 0.5);
	if (directions === 5) phases.push(-phases.reduce((sum, phase) => sum + phase, 0));
	const turn = directions === 5 ? (2 * Math.PI) / 5 : Math.PI / 4;
	return phases.map((phase, i) => ({
		direction: new Vector2(Math.cos(i * turn), Math.sin(i * turn)),
		phase
	}));
}

/**
 * Bounds the grid points whose rhomb can reach the target. A point `z` maps to
 * `(n / 2) z + Σ (phase + λ) direction` with `0 <= λ <= 1`.
 */
function crossingRegion(grid: readonly LineFamily[], target: ChartRect): ChartRect {
	const scale = 2 / grid.length;
	const shift = (axis: 'x' | 'y', limit: 'min' | 'max') =>
		grid.reduce(
			(sum, { direction, phase }) =>
				sum + phase * direction[axis] + Math[limit](direction[axis], 0),
			0
		);
	// A rhomb extends less than two edges from any of its corners.
	return {
		left: (target.left - 2 - shift('x', 'max')) * scale,
		right: (target.right + 2 - shift('x', 'min')) * scale,
		low: (target.low - 2 - shift('y', 'max')) * scale,
		high: (target.high + 2 - shift('y', 'min')) * scale
	};
}

/** Intersects two line families inside a region; `address` rounds up as in equation 4.3. */
function crossings(
	grid: readonly LineFamily[],
	first: number,
	second: number,
	region: ChartRect
): Crossing[] {
	const a = grid[first];
	const b = grid[second];
	const determinant = a.direction.cross(b.direction);
	return lineIndices(a, region).flatMap((i) =>
		lineIndices(b, region).flatMap((j) => {
			const alongA = (i - a.phase) / determinant;
			const alongB = (j - b.phase) / determinant;
			const x = alongA * b.direction.y - alongB * a.direction.y;
			const y = alongB * a.direction.x - alongA * b.direction.x;
			if (x < region.left || x > region.right || y < region.low || y > region.high) return [];
			const point = new Vector2(x, y);
			const address = grid.map(({ direction, phase }) => Math.ceil(direction.dot(point) + phase));
			address[first] = i;
			address[second] = j;
			return [{ point, address }];
		})
	);
}

/** Integers of the lines of one family that cross a region. */
function lineIndices({ direction, phase }: LineFamily, region: ChartRect): number[] {
	const { left, right, low, high } = region;
	const across = [left * direction.x, right * direction.x];
	const upward = [low * direction.y, high * direction.y];
	const start = Math.ceil(Math.min(...across) + Math.min(...upward) + phase);
	const end = Math.floor(Math.max(...across) + Math.max(...upward) + phase);
	return Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => start + i);
}

/** Tile of one crossing in units of the edge. */
function dualRhomb(
	grid: readonly LineFamily[],
	address: readonly number[],
	first: number,
	second: number
): Rhomb {
	const origin = grid.reduce(
		(sum, { direction }, i) => sum.addScaledVector(direction, address[i]),
		new Vector2()
	);
	const a = grid[first].direction;
	const b = grid[second].direction;
	const [near, far] = a.cross(b) > 0 ? [a, b] : [b, a];
	const beside = origin.clone().add(near);
	const corners = [origin, beside, beside.clone().add(far), origin.clone().add(far)];
	return { key: `${address.join()}/${first}${second}`, corners };
}

function overlaps(corners: readonly Vector2[], { left, right, low, high }: ChartRect): boolean {
	const xs = corners.map(({ x }) => x);
	const ys = corners.map(({ y }) => y);
	return (
		Math.max(...xs) > left &&
		Math.min(...xs) < right &&
		Math.max(...ys) > low &&
		Math.min(...ys) < high
	);
}
