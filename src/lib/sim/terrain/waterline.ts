/** Samples signed ground clearance and contours the terrain triangles with dry ground on the left. */

import { clamp } from 'three/src/math/MathUtils.js';
import { layout } from './terrain-raster.ts';
import type { TerrainSurface } from './terrain-surface.ts';

type Site = readonly [x: number, z: number];
type Bank = readonly [Site, Site];

/** Ground elevation and signed distance above the water table in vertical meters. */
export interface GroundSample {
	readonly height: number;
	/** Negative under water, infinite without a water source. */
	readonly gap: number;
}

const contours = new WeakMap<TerrainSurface, readonly Bank[]>();

/** Extends boundary samples to callers outside the finite terrain crop. */
export function clampedSample(
	surface: TerrainSurface,
	x: number,
	z: number
): ReturnType<TerrainSurface['sample']> {
	const radius = surface.size / 2;
	return surface.sample(clamp(x, -radius, radius), clamp(z, -radius, radius));
}

/** Both elevations use the same barycentric weights, so the gap is affine on each triangle. */
export function sampleGround(surface: TerrainSurface, [x, z]: Site): GroundSample {
	const { height, level } = clampedSample(surface, x, z);
	return { height, gap: level === null ? Infinity : height - level };
}

/** Marches the two triangles split at u + v = 1 once per surface, independent of any Grid. */
export function waterline(surface: TerrainSurface): readonly Bank[] {
	const known = contours.get(surface);
	if (known) return known;
	const lines: Bank[] = [];
	if (surface.wet) march(surface, lines);
	contours.set(surface, lines);
	return lines;
}

function march(surface: TerrainSurface, lines: Bank[]): void {
	const triangle = marcher(surface, lines);
	const stride = surface.cells + 1;
	for (let i = 0; i < surface.cells * stride; i++) {
		if ((i + 1) % stride === 0) continue;
		triangle(i, i + 1, i + stride);
		triangle(i + stride + 1, i + stride, i + 1);
	}
}

function marcher(surface: TerrainSurface, lines: Bank[]) {
	const { cells, spacing } = surface;
	const stride = cells + 1;
	const data = surface.pack();
	const at = (index: number) => index * layout.stride;
	const gap = (i: number) => data[at(i) + layout.ground] - data[at(i) + layout.water];
	const stops = new Map<number, Site>();
	function crossing(i: number, j: number): Site {
		const key = Math.min(i, j) * stride ** 2 + Math.max(i, j);
		const shared = stops.get(key);
		if (shared) return shared;
		const fraction = gap(i) / (gap(i) - gap(j));
		const interpolate = (start: number, end: number) =>
			(start - cells / 2 + fraction * (end - start)) * spacing;
		const point: Site = [
			interpolate(i % stride, j % stride),
			interpolate(Math.floor(i / stride), Math.floor(j / stride))
		];
		stops.set(key, point);
		return point;
	}
	return (first: number, second: number, third: number) => {
		const wet = gap(first) < 0;
		const sameNext = wet === gap(second) < 0;
		const sameLast = wet === gap(third) < 0;
		if (sameNext && sameLast) return;
		const start = sameNext ? crossing(second, third) : crossing(first, second);
		const end = sameLast ? crossing(second, third) : crossing(third, first);
		const segment = cropToTerrain(wet ? [end, start] : [start, end], surface.size / 2);
		if (segment) lines.push(segment);
	};
}

/** Clips a contour or survey line to the finite terrain, including fractional edge cells. */
export function cropToTerrain([start, end]: Bank, radius: number): Bank | undefined {
	let enter = 0;
	let leave = 1;
	for (const axis of [0, 1]) {
		const step = end[axis] - start[axis];
		if (!step && Math.abs(start[axis]) > radius) return;
		if (!step) continue;
		const near = (-radius - start[axis]) / step;
		const far = (radius - start[axis]) / step;
		enter = Math.max(enter, Math.min(near, far));
		leave = Math.min(leave, Math.max(near, far));
	}
	if (enter >= leave) return;
	const point = (fraction: number): Site => [
		start[0] + fraction * (end[0] - start[0]),
		start[1] + fraction * (end[1] - start[1])
	];
	return [enter ? point(enter) : start, leave < 1 ? point(leave) : end];
}
