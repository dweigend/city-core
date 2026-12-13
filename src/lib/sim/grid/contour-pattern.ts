/** Generates a sinusoidally warped square chart of convex straight-edged parallelograms. */

import type { Cell } from './cell-frame.ts';
import type { ContourValues } from './grid-options.ts';
import { checkLattice } from './lattice-clipping.ts';
import { bounds, type Point, type Ring, type Shape, tolerance } from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';
import { CLIP_PADDING, clipTiles } from './tile-clipping.ts';

/** Clips warped contour parallelograms to district borders. */
export function contourPattern(
	{ cellSize, rotation }: ContourValues,
	pool: PointPool,
	shape: Shape
): Cell[] {
	const cosine = Math.cos(rotation);
	const sine = Math.sin(rotation);
	const localPad = (CLIP_PADDING * pool.epsilon) / cellSize + tolerance;
	const local = ([x, z]: Point): Point => [
		(cosine * x + sine * z) / cellSize,
		(cosine * z - sine * x) / cellSize
	];
	const toWorld = ([u, v]: Point): Point => [
		cellSize * (cosine * u - sine * v),
		cellSize * (sine * u + cosine * v)
	];
	const world = (point: Point): Point => pool.weld(toWorld(point));
	return clipTiles(tiles(shape.flat().map(local), localPad), shape, pool, world);
}

/** Maximum chart displacement in cell widths. */
const CONTOUR_AMPLITUDE = 1.2;
/** Horizontal cell widths per radian of the contour wave. */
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
		yield* contourColumn(x, bottom, top);
	}
}

function rowRange(x: number, minZ: number, maxZ: number): readonly [number, number] {
	const startShift = contourShift(x);
	const endShift = contourShift(x + 1);
	const bottom = Math.ceil(minZ - 1 - Math.max(startShift, endShift));
	const top = Math.floor(maxZ - Math.min(startShift, endShift)) + 1;
	return [bottom, top];
}

function* contourColumn(x: number, bottom: number, top: number): Generator<Cell> {
	for (let z = bottom; z < top; z++) yield { key: `contour/${x}/${z}`, ring: contourRing(x, z) };
}
