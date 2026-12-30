/** Splits a rectangle with rectangular holes into free cells and the rim around them. */

import type { Vec2 } from '../../ports.ts';
import type { SurfaceRect } from '../contracts/surfaces.ts';

/** Straight piece of rim in local meters. The free area lies on the side of `inward`. */
export interface RimSegment {
	readonly start: Vec2;
	readonly end: Vec2;
	readonly inward: Vec2;
}

/** Cut positions along both axes and the free state of each cell. */
interface CellGrid {
	readonly us: readonly number[];
	readonly vs: readonly number[];
	isFree(column: number, row: number): boolean;
}

/** Free cells of `area`, merged along `u`. No cell overlaps a hole. */
export function freeCells(area: SurfaceRect, holes: readonly SurfaceRect[]): SurfaceRect[] {
	const { us, vs, isFree } = cutGrid(area, holes);
	return vs.slice(0, -1).flatMap((v0, row) =>
		runs(us.length - 1, (column) => isFree(column, row)).map(([first, last]) => ({
			u0: us[first],
			u1: us[last + 1],
			v0,
			v1: vs[row + 1]
		}))
	);
}

/** Outline of the free area as straight segments, holes included. */
export function freeRim(area: SurfaceRect, holes: readonly SurfaceRect[]): RimSegment[] {
	const { us, vs, isFree } = cutGrid(area, holes);
	const rows = edges(vs, us, (column, row) => isFree(column, row)).map(
		({ at, from, to, side }): RimSegment => ({
			start: [from, at],
			end: [to, at],
			inward: [0, side]
		})
	);
	const columns = edges(us, vs, (row, column) => isFree(column, row)).map(
		({ at, from, to, side }): RimSegment => ({
			start: [at, from],
			end: [at, to],
			inward: [side, 0]
		})
	);
	return [...rows, ...columns];
}

/** Border runs on the lines `across`, each with the side on which the free cells lie. */
function edges(
	across: readonly number[],
	along: readonly number[],
	isFree: (alongIndex: number, acrossIndex: number) => boolean
) {
	return across.flatMap((at, line) =>
		([1, -1] as const).flatMap((side) => {
			const [inner, outer] = side === 1 ? [line, line - 1] : [line - 1, line];
			return runs(along.length - 1, (i) => isFree(i, inner) && !isFree(i, outer)).map(
				([first, last]) => ({ at, from: along[first], to: along[last + 1], side })
			);
		})
	);
}

function cutGrid(area: SurfaceRect, holes: readonly SurfaceRect[]): CellGrid {
	const uCuts = holes.flatMap(({ u0, u1 }) => [u0, u1]);
	const vCuts = holes.flatMap(({ v0, v1 }) => [v0, v1]);
	const us = cuts(area.u0, area.u1, uCuts);
	const vs = cuts(area.v0, area.v1, vCuts);
	const isFree = (column: number, row: number) => {
		if (column < 0 || row < 0 || column >= us.length - 1 || row >= vs.length - 1) return false;
		const u = (us[column] + us[column + 1]) / 2;
		const v = (vs[row] + vs[row + 1]) / 2;
		return !holes.some((hole) => u > hole.u0 && u < hole.u1 && v > hole.v0 && v < hole.v1);
	};
	return { us, vs, isFree };
}

function cuts(low: number, high: number, values: readonly number[]): number[] {
	const inner = values.filter((value) => value > low && value < high);
	return [...new Set([low, high, ...inner])].sort((a, b) => a - b);
}

/** Index ranges `[first, last]` of consecutive entries that pass `test`. */
function runs(count: number, test: (index: number) => boolean): [number, number][] {
	const found: [number, number][] = [];
	for (let i = 0; i < count; i++) {
		if (!test(i)) continue;
		const run = found.at(-1);
		if (run && run[1] === i - 1) run[1] = i;
		else found.push([i, i]);
	}
	return found;
}
