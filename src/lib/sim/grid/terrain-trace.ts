/** Walks exact terrain triangle intervals for both CPU boundary probes and draped lines. */

import { clamp } from 'three/src/math/MathUtils.js';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import type { GridAdaptOptions } from './grid-options.ts';
import { distance, midpoint, mix, type Point } from './planar-geometry.ts';

interface Crossing {
	/** World-space position on the probed edge. */
	readonly point: Point;
	/** Distance along the edge in meters. */
	readonly offset: number;
	/** Prefer water over a grade transition at equal distance. */
	readonly shore: boolean;
}

/** Halvings of one triangle interval, finer than Float32 coordinate precision. */
const BISECTIONS = 24;

/** X and Z components of a point. */
const AXES = [0, 1] as const;

/** Clamps both axes for vertices outside the finite ground window. */
export function groundHeight(surface: TerrainSurface, x: number, z: number): number {
	return clampedSample(surface, x, z).height;
}

/** True where the water table lies above the ground. Always dry without a water source. */
export function submerged(surface: TerrainSurface, x: number, z: number): boolean {
	const { height, level } = clampedSample(surface, x, z);
	return level !== null && height < level;
}

/** Clips to the square, then splits at raster rows, columns and the u + v = 1 diagonals. */
export function terrainTrace(surface: TerrainSurface, start: Point, end: Point): Point[] {
	const radius = surface.size / 2;
	let enter = 0;
	let leave = 1;
	for (const axis of AXES) {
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
	const stops = [0, 1];
	const { spacing } = surface;
	addStops(stops, first[0], last[0], spacing);
	addStops(stops, first[1], last[1], spacing);
	addStops(stops, first[0] + first[1], last[0] + last[1], spacing);
	stops.sort((firstStop, lastStop) => firstStop - lastStop);
	return stops
		.filter((fraction, i) => fraction !== stops[i - 1])
		.map((fraction) => {
			const [x, z] = mix(first, last, fraction);
			return [clamp(x, -radius, radius), clamp(z, -radius, radius)];
		});
}

/** Walks a trace from its vertex to the closest crossing beyond the weld distance. */
export function nearestCrossing(
	surface: TerrainSurface,
	adapt: GridAdaptOptions,
	start: Point,
	trace: readonly Point[],
	epsilon: number,
	best?: Crossing
): Crossing | undefined {
	if (!trace.length) return best;
	const morph = adapt.shore === 'morph';
	const threshold = adapt.maxGrade ?? Infinity;
	const exceeds = (point: Point) =>
		threshold < Infinity && surface.sample(...point).grade > threshold;
	let previous = trace[0];
	let clearance = shoreDistance(surface, previous, morph);
	let steep = exceeds(previous);
	for (let i = 1; i < trace.length; i++) {
		if (best && distance(start, previous) > best.offset) return best;
		const next = shoreDistance(surface, trace[i], morph);
		const slope = exceeds(midpoint(previous, trace[i]));
		if (steep !== slope) best = nearer(crossingAt(start, previous, false), epsilon, best);
		const bank = bankCrossing(surface, previous, trace[i], clearance, next);
		const shore = bank && crossingAt(start, bank, true);
		// A dry-to-dry river cut still has its far bank ahead of a crossing at the vertex.
		if (shore && shore.offset > epsilon) return nearer(shore, epsilon, best);
		steep = slope;
		previous = trace[i];
		clearance = next;
	}
	// The two half-edge probes can meet exactly on a raster break.
	if (steep === exceeds(previous)) return best;
	return nearer(crossingAt(start, previous, false), epsilon, best);
}

function clampedSample(surface: TerrainSurface, x: number, z: number) {
	const radius = surface.size / 2;
	return surface.sample(clamp(x, -radius, radius), clamp(z, -radius, radius));
}

function crossingAt(start: Point, point: Point, shore: boolean): Crossing {
	return { point, offset: distance(start, point), shore };
}

/** A crossing within the weld distance is the vertex itself and never hides a farther one. */
function nearer(candidate: Crossing, epsilon: number, best?: Crossing): Crossing | undefined {
	if (candidate.offset <= epsilon) return best;
	if (!best || candidate.offset < best.offset) return candidate;
	return candidate.shore && !best.shore && candidate.offset === best.offset ? candidate : best;
}

function addStops(stops: number[], start: number, end: number, pitch: number): void {
	const first = Math.floor(Math.min(start, end) / pitch) + 1;
	const limit = Math.max(start, end) / pitch;
	for (let i = first; i < limit; i++) stops.push((i * pitch - start) / (end - start));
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
	for (let i = 0; i < BISECTIONS; i++) {
		const middle = midpoint(start, end);
		if (shoreDistance(surface, middle) < 0 === wet) start = middle;
		else end = middle;
	}
	return midpoint(start, end);
}
