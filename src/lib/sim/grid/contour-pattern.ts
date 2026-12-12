/** Generates a sinusoidally warped square chart of convex straight-edged parallelograms. */

import { outline, type Pattern } from './border-chain.ts';
import type { Cell } from './cell-frame.ts';
import type { ContourValues } from './grid-options.ts';
import { checkLattice, latticeLimits } from './lattice-clipping.ts';
import {
	type Bounds,
	bounds,
	type Edge,
	edges,
	overlaps,
	type Point,
	type Ring,
	tolerance
} from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';
import { mergeSlivers } from './sliver-cleanup.ts';
import { clipTiles, edgeStops } from './tile-clipping.ts';

/** Clips warped contour parallelograms to negotiated district borders. */
export function contourPattern({ cellSize, rotation }: ContourValues, pool: PointPool): Pattern {
	const cosine = Math.cos(rotation);
	const sine = Math.sin(rotation);
	const localPad = (2 * pool.epsilon) / cellSize + tolerance;
	const local = ([x, z]: Point): Point => [
		(cosine * x + sine * z) / cellSize,
		(cosine * z - sine * x) / cellSize
	];
	const toWorld = ([u, v]: Point): Point => [
		cellSize * (cosine * u - sine * v),
		cellSize * (sine * u + cosine * v)
	];
	const world = (point: Point): Point => pool.weld(toWorld(point));
	const roundedWorld = (point: Point): Point => froundPoint(toWorld(point));
	return {
		crossings: (edge) => contourCrossings(edge, local, roundedWorld, localPad, pool.epsilon),
		fill(loops, chains) {
			if (!loops.length) return [];
			const shape = outline(loops, chains, 'final');
			const cells = clipTiles(tiles(shape.flat().map(local), localPad), shape, pool, world);
			return mergeSlivers(cells, cellSize ** 2 * latticeLimits.sliverFraction);
		}
	};
}

const CONTOUR_AMPLITUDE = 1.2;
const CONTOUR_SCALE = 7;

function contourShift(x: number): number {
	return CONTOUR_AMPLITUDE * Math.sin(x / CONTOUR_SCALE);
}

function contourRing(x: number, z: number): Ring {
	const startShift = contourShift(x);
	const endShift = contourShift(x + 1);
	return [
		[x, z + startShift],
		[x + 1, z + endShift],
		[x + 1, z + 1 + endShift],
		[x, z + 1 + startShift]
	];
}

function contourCrossings(
	edge: Edge,
	local: (point: Point) => Point,
	roundedWorld: (point: Point) => Point,
	pad: number,
	epsilon: number
): number[] {
	const localEdge: Edge = [local(edge[0]), local(edge[1])];
	const left = Math.floor(Math.min(localEdge[0][0], localEdge[1][0]) - pad);
	const right = Math.floor(Math.max(localEdge[0][0], localEdge[1][0]) + pad) + 1;
	checkLattice([left, right], right - left);
	const edgeBox = bounds(edge);
	const stops: number[] = [];
	let count = 0;
	for (let x = left; x < right; x++) {
		const [minZ, maxZ] = segmentZRange(localEdge, x - pad, x + 1 + pad);
		const [bottom, top] = rowRange(x, minZ - pad, maxZ + pad);
		count += Math.max(0, top - bottom);
		checkLattice([bottom, top], count);
		collectColumnStops(edge, edgeBox, x, bottom, top, roundedWorld, epsilon, stops);
	}
	return stops;
}

function collectColumnStops(
	edge: Edge,
	edgeBox: Bounds,
	x: number,
	bottom: number,
	top: number,
	roundedWorld: (point: Point) => Point,
	epsilon: number,
	stops: number[]
): void {
	for (let z = bottom; z < top; z++) {
		const ring = contourRing(x, z).map(roundedWorld);
		if (!overlaps(bounds(ring), edgeBox, epsilon)) continue;
		stops.push(...edgeStops(edge, edges(ring), epsilon));
	}
}

function* tiles(boundary: Ring, pad: number): Generator<Cell> {
	const { min, max } = bounds(boundary);
	const left = Math.floor(min[0] - pad);
	const right = Math.floor(max[0] + pad) + 1;
	checkLattice([left, right], right - left);
	let count = 0;
	for (let x = left; x < right; x++) {
		const [bottom, top] = rowRange(x, min[1] - pad, max[1] + pad);
		count += Math.max(0, top - bottom);
		checkLattice([bottom, top], count);
		for (let z = bottom; z < top; z++) {
			yield { key: `contour/${x}/${z}`, ring: contourRing(x, z) };
		}
	}
}

function rowRange(x: number, minZ: number, maxZ: number): readonly [number, number] {
	const startShift = contourShift(x);
	const endShift = contourShift(x + 1);
	const bottom = Math.ceil(minZ - 1 - Math.max(startShift, endShift));
	const top = Math.floor(maxZ - Math.min(startShift, endShift)) + 1;
	return [bottom, top];
}

function segmentZRange(
	[[startX, startZ], [endX, endZ]]: Edge,
	minX: number,
	maxX: number
): readonly [number, number] {
	const spanX = endX - startX;
	if (Math.abs(spanX) <= tolerance) return [Math.min(startZ, endZ), Math.max(startZ, endZ)];
	const first = clamp((minX - startX) / spanX, 0, 1);
	const second = clamp((maxX - startX) / spanX, 0, 1);
	const firstZ = startZ + first * (endZ - startZ);
	const secondZ = startZ + second * (endZ - startZ);
	return [Math.min(firstZ, secondZ), Math.max(firstZ, secondZ)];
}

function clamp(value: number, low: number, high: number): number {
	return Math.min(high, Math.max(low, value));
}

function froundPoint([x, z]: Point): Point {
	return [Math.fround(x), Math.fround(z)];
}
