/** Cuts a recessed glazing polygon along floor slab bands and vertical mullion lines. */

import type { Vector2 } from 'three/src/math/Vector2.js';
import { clipAxis } from './ring-clip.ts';

/** Horizontal slab or vertical mullion cut line in chart meters. */
export interface GridLine {
	readonly at: number;
	readonly solidAbove: boolean;
}

/** Panes per storey between the transoms of a lattice. */
const TRANSOMS = 6;
/** Narrowest cut in meters whose two ends stay apart as Float32 stations. */
const MIN_CUT = 0.0002;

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
	const slack = Math.min(0.1, pitch * 0.15);
	const inner = Math.min(0.03, half * 0.5);
	const lines: GridLine[] = [];
	for (let i = Math.ceil((low - half - origin) / pitch); origin + i * pitch - half < high; i++) {
		const at = origin + i * pitch;
		const bottom = clearEdge(at - half, at - half - slack, at - inner, values, faces, margin);
		const top = clearEdge(at + half, at + inner, at + half + slack, values, faces, margin);
		lines.push({ at: bottom, solidAbove: true }, { at: top, solidAbove: false });
	}
	return lines;
}

/** Places repeating bars across one axis that clear the stations of a seat. */
export function gridBars(
	stations: readonly Vector2[],
	axis: 'x' | 'y',
	origin: number,
	pitch: number,
	width: number
): GridLine[] {
	const values = stations.map((point) => point[axis]);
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

/** Divides every storey between its slab bands by level bars. */
export function transomRows(
	seat: readonly Vector2[],
	slabs: readonly GridLine[],
	datum: number,
	floor: number,
	width: number
): GridLine[] {
	const bars = gridBars(seat, 'y', datum, floor / TRANSOMS, width);
	// Slab lines alternate between the lower and the upper edge of a band.
	const clear = (at: number) =>
		slabs.every(({ at: edge, solidAbove }, i) => {
			const [low, high] = solidAbove ? [edge, slabs[i + 1].at] : [slabs[i - 1].at, edge];
			return at + width < low || at - width > high;
		});
	return bars.filter((_, i) => clear(bars[i - (i % 2)].at) && clear(bars[i - (i % 2) + 1].at));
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
): number {
	const candidates = edgeCandidates(target, min, max);
	const clear = (edge: number) => values.every((value) => Math.abs(value - edge) >= margin);
	const crisp = candidates.find(
		(edge) => clear(edge) && faces.every((face) => !narrowGlazingCut(face, edge))
	);
	if (crisp !== undefined) return crisp;
	// A sliver triangle narrow across the whole window must not drop the floor slab band.
	const away = candidates.find(clear);
	if (away !== undefined) return away;
	return furthestEdge(candidates, values);
}

function edgeCandidates(target: number, min: number, max: number): number[] {
	const span = Math.max(target - min, max - target);
	const stepSize = Math.max(1e-4, span / 20);
	const list = target >= min && target <= max ? [target] : [];
	for (let step = 1; step <= 20; step++) {
		const offset = step * stepSize;
		if (target - offset >= min) list.push(target - offset);
		if (target + offset <= max) list.push(target + offset);
	}
	return list;
}

function furthestEdge(candidates: readonly number[], values: readonly number[]): number {
	let best = candidates[0];
	let gap = -1;
	for (const edge of candidates) {
		const nearest = values.reduce((min, value) => Math.min(min, Math.abs(value - edge)), Infinity);
		if (nearest > gap) {
			gap = nearest;
			best = edge;
		}
	}
	return best;
}

/** Detects a floor slice that would weld two corners of a glazing triangle. */
function narrowGlazingCut(face: readonly Vector2[], y: number): boolean {
	let left = Infinity;
	let right = -Infinity;
	for (let i = 0; i < 3; i++) {
		const start = face[i];
		const end = face[(i + 1) % 3];
		if (start.y < y === end.y < y) continue;
		const x = start.x + ((end.x - start.x) * (y - start.y)) / (end.y - start.y);
		left = Math.min(left, x);
		right = Math.max(right, x);
	}
	return right >= left && right - left < MIN_CUT;
}
