/** Walks exact terrain triangle intervals for both CPU boundary probes and draped lines. */

import { clamp } from 'three/src/math/MathUtils.js';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import type { GridAdaptOptions } from './grid-options.ts';
import { distance, mix, type Point } from './planar-geometry.ts';

interface Crossing {
	/** World-space position on the probed edge. */
	readonly point: Point;
	/** Distance along the edge in meters. */
	readonly offset: number;
	/** Prefer water over a grade transition at equal distance. */
	readonly shore: boolean;
}

/** Halvings of one triangle interval, finer than Float32 coordinate precision. */
const bisections = 24;

/** Clamps both axes for vertices outside the finite ground window. */
export function groundHeight(surface: TerrainSurface, x: number, z: number): number {
	const radius = surface.size / 2;
	return surface.sample(clamp(x, -radius, radius), clamp(z, -radius, radius)).height;
}

/** Clips to the square, then splits at raster rows, columns and the u + v = 1 diagonals. */
export function terrainTrace(surface: TerrainSurface, start: Point, end: Point): Point[] {
	const radius = surface.size / 2;
	let enter = 0;
	let leave = 1;
	for (const axis of [0, 1]) {
		const delta = end[axis] - start[axis];
		if (!delta && Math.abs(start[axis]) > radius) return [];
		if (!delta) continue;
		const low = (-radius - start[axis]) / delta;
		const high = (radius - start[axis]) / delta;
		enter = Math.max(enter, Math.min(low, high));
		leave = Math.min(leave, Math.max(low, high));
	}
	if (enter >= leave) return [];
	const first = mix(start, end, enter);
	const last = mix(start, end, leave);
	const stops = new Set([0, 1]);
	const { spacing } = surface;
	addStops(stops, first[0], last[0], spacing);
	addStops(stops, first[1], last[1], spacing);
	addStops(stops, first[0] + first[1], last[0] + last[1], spacing);
	return [...stops]
		.sort((firstStop, lastStop) => firstStop - lastStop)
		.map((fraction) => {
			const [x, z] = mix(first, last, fraction);
			return [clamp(x, -radius, radius), clamp(z, -radius, radius)];
		});
}

/** Finds the closest crossing toward an adjacent vertex, including dry-to-dry river cuts. */
export function nearestCrossing(
	surface: TerrainSurface,
	adapt: GridAdaptOptions,
	start: Point,
	end: Point,
	best?: Crossing
): Crossing | undefined {
	const trace = terrainTrace(surface, start, end);
	if (!trace.length) return best;
	let previous = trace[0];
	const morph = adapt.shore === 'morph';
	const threshold = adapt.maxGrade ?? Infinity;
	let clearance = shoreDistance(surface, previous, morph);
	let steep = surface.sample(...previous).grade > threshold;
	for (const point of trace.slice(1)) {
		const offset = distance(start, previous);
		if (best && offset > best.offset) return best;
		const next = shoreDistance(surface, point, morph);
		const bank = bankCrossing(surface, previous, point, clearance, next);
		const slope =
			threshold < Infinity && surface.sample(...mix(previous, point, 0.5)).grade > threshold;
		if (steep !== slope) best = chooseSlope(previous, offset, best);
		if (bank) return chooseBank(start, bank, best);
		steep = slope;
		previous = point;
		clearance = next;
	}
	// The two half-edge probes can meet exactly on a raster break.
	if (threshold === Infinity) return best;
	const endSteep = surface.sample(...previous).grade > threshold;
	if (steep === endSteep) return best;
	return chooseSlope(previous, distance(start, previous), best);
}

function chooseSlope(point: Point, offset: number, best?: Crossing): Crossing {
	if (best && best.offset <= offset) return best;
	return { point, offset, shore: false };
}

function addStops(stops: Set<number>, start: number, end: number, pitch: number): void {
	const first = Math.floor(Math.min(start, end) / pitch) + 1;
	const limit = Math.max(start, end) / pitch;
	for (let i = first; i < limit; i++) stops.add((i * pitch - start) / (end - start));
}

function shoreDistance(surface: TerrainSurface, point: Point, enabled = true): number {
	if (!enabled) return Infinity;
	const { height, level } = surface.sample(...point);
	return level === null ? Infinity : height - level;
}

/** Grade jumps at triangle edges. Only the continuous shoreline needs bisection. */
function bankCrossing(
	surface: TerrainSurface,
	start: Point,
	end: Point,
	clearance: number,
	next: number
): Point | undefined {
	if (clearance === 0) return start;
	if (next === 0) return end;
	const wet = clearance < 0;
	if (wet === next < 0) return;
	for (let i = 0; i < bisections; i++) {
		const middle = mix(start, end, 0.5);
		if (shoreDistance(surface, middle) < 0 === wet) start = middle;
		else end = middle;
	}
	return mix(start, end, 0.5);
}

function chooseBank(start: Point, point: Point, best?: Crossing): Crossing {
	const offset = distance(start, point);
	if (best && (offset > best.offset || (offset === best.offset && best.shore))) return best;
	return { point, offset, shore: true };
}
