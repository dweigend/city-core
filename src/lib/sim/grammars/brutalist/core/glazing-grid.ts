/** Cuts a recessed glazing polygon along floor slab bands and vertical mullion lines. */

import type { Vector2 } from 'three/src/math/Vector2.js';
import { narrowGlazingCut } from '../monolith-reveal.ts';
import { clipAxis } from './planar-holes.ts';

/** Horizontal slab or vertical mullion cut line in chart meters. */
export interface GridLine {
	readonly at: number;
	readonly solidAbove: boolean;
}

/** Shifts slab band edges off near-grazing vertices so no glass crosses a floor level. */
export function slabRows(
	seat: readonly Vector2[],
	faces: readonly Vector2[][],
	origin: number,
	pitch: number
): GridLine[] {
	const values = seat.map((point) => point.y);
	const low = Math.min(...values);
	const high = Math.max(...values);
	const margin = Math.min(0.008, pitch * 0.025);
	const half = Math.min(0.14, pitch * 0.14);
	const lines: GridLine[] = [];
	for (let i = Math.ceil((low - half - origin) / pitch); origin + i * pitch - half < high; i++) {
		const at = origin + i * pitch;
		const bottom = clearEdge(at - half, at - half - 0.1, at - 0.03, values, faces, margin);
		const top = clearEdge(at + half, at + 0.03, at + half + 0.1, values, faces, margin);
		if (bottom === undefined || top === undefined) continue;
		lines.push({ at: bottom, solidAbove: true }, { at: top, solidAbove: false });
	}
	return lines;
}

/** Places repeating vertical mullion bands that clear existing seat vertices. */
export function mullionColumns(
	ring: readonly Vector2[],
	origin: number,
	pitch: number,
	width: number
): GridLine[] {
	const values = ring.map((point) => point.x);
	const low = Math.min(...values);
	const high = Math.max(...values);
	const lines: GridLine[] = [];
	const margin = Math.min(0.008, pitch * 0.025);
	const half = Math.min(width / 2, pitch * 0.14);
	for (let i = Math.ceil((low - half - origin) / pitch); origin + i * pitch - half < high; i++) {
		const at = origin + i * pitch;
		const edges = [at - half, at + half];
		if (edges.some((edge) => values.some((value) => Math.abs(value - edge) < margin))) continue;
		lines.push({ at: edges[0], solidAbove: true }, { at: edges[1], solidAbove: false });
	}
	return lines;
}

/** Splits a polygon across ordered grid lines into solid bands and open panes. */
export function cutTiles(
	polygon: Vector2[],
	axis: 'x' | 'y',
	lines: readonly GridLine[]
): { ring: Vector2[]; solid: boolean }[] {
	const tiles = [];
	let ring = polygon;
	let solid = false;
	for (const line of lines) {
		if (ring.every((point) => point[axis] >= line.at)) {
			solid = line.solidAbove;
			continue;
		}
		if (ring.every((point) => point[axis] <= line.at)) break;
		const slice = clipAxis(ring, axis, line.at, -1);
		if (slice.length >= 3) tiles.push({ ring: slice, solid });
		ring = clipAxis(ring, axis, line.at, 1);
		solid = line.solidAbove;
	}
	if (ring.length >= 3) tiles.push({ ring, solid });
	return tiles;
}

function clearEdge(
	target: number,
	min: number,
	max: number,
	values: readonly number[],
	faces: readonly Vector2[][],
	margin: number
): number | undefined {
	const fits = (edge: number) =>
		edge >= min &&
		edge <= max &&
		values.every((value) => Math.abs(value - edge) >= margin) &&
		faces.every((face) => !narrowGlazingCut(face, edge));
	if (fits(target)) return target;
	for (let step = 1; step <= 20; step++) {
		const offset = step * 0.005;
		if (fits(target - offset)) return target - offset;
		if (fits(target + offset)) return target + offset;
	}
	return undefined;
}
