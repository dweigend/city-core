/** Clips a rotated square lattice to the negotiated district outline. */

import { outline, type Pattern } from './border-chain.ts';
import type { Cell } from './cell-frame.ts';
import { triangulate } from './constrained-triangulation.ts';
import type { SquareValues } from './grid-options.ts';
import {
	bounds,
	type Edge,
	edges,
	overlaps,
	type Point,
	type Ring,
	type Shape,
	tolerance
} from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';
import { groupComponents, membership, partition, trace } from './region-boundary.ts';
import { mergeSlivers } from './sliver-cleanup.ts';

const MAX_TILES = 20000;
const SLIVER_FRACTION = 0.25;

/** Uses integer lattice addresses, adding a piece index when clipping splits a tile. */
export function squarePattern({ cellSize, rotation }: SquareValues, pool: PointPool): Pattern {
	const cosine = Math.cos(rotation);
	const sine = Math.sin(rotation);
	const local = ([x, z]: Point): Point => [
		(cosine * x + sine * z) / cellSize,
		(cosine * z - sine * x) / cellSize
	];
	const world = (u: number, v: number): Point =>
		pool.weld([cellSize * (cosine * u - sine * v), cellSize * (sine * u + cosine * v)]);
	return {
		crossings: ([start, end]) => latticeCrossings(local(start), local(end)),
		fill(loops, chains) {
			if (!loops.length) return [];
			const shape = outline(loops, chains, 'final');
			const border = shape.flatMap(edges).map((edge) => ({ edge, box: bounds(edge) }));
			const cells: Cell[] = [];
			for (const [x, z] of tileOrigins(shape.flat().map(local))) {
				const ring = [world(x, z), world(x + 1, z), world(x + 1, z + 1), world(x, z + 1)];
				const box = bounds(ring);
				const nearby = border
					.filter((side) => overlaps(box, side.box, pool.epsilon))
					.map((side) => side.edge);
				const pieces = clipTile(ring, shape, nearby, pool);
				for (const [i, piece] of pieces.entries())
					cells.push({ key: `square/${x}/${z}/${i}`, ring: piece });
			}
			return mergeSlivers(cells, cellSize ** 2 * SLIVER_FRACTION);
		}
	};
}

function latticeCrossings(start: Point, end: Point): number[] {
	const stops: number[] = [];
	for (const axis of [0, 1]) {
		const delta = end[axis] - start[axis];
		if (Math.abs(delta) <= tolerance) continue;
		const first = Math.floor(Math.min(start[axis], end[axis]));
		const last = Math.ceil(Math.max(start[axis], end[axis]));
		checkLattice([first, last], last - first);
		for (let line = first + 1; line < last; line++) {
			const fraction = (line - start[axis]) / delta;
			stops.push(fraction);
		}
	}
	return stops;
}

function* tileOrigins(shape: Ring): Generator<Point> {
	const { min, max } = bounds(shape);
	const [left, bottom] = min.map(Math.floor);
	const [right, top] = max.map(Math.ceil);
	checkLattice([left, right, bottom, top], (right - left) * (top - bottom));
	for (let z = bottom; z < top; z++) {
		for (let x = left; x < right; x++) yield [x, z];
	}
}

function checkLattice(indices: number[], count: number): void {
	if (!indices.every(Number.isSafeInteger))
		throw new RangeError('Grid lattice must fit safe integer coordinates');
	if (count > MAX_TILES) throw new RangeError('Increase cellSize for this square lattice');
}

function clipTile(tile: Ring, shape: Shape, nearby: Edge[], pool: PointPool): Ring[] {
	if (!nearby.length) {
		const [inside] = membership(shape, [], [tile[0], tile[2]], pool.epsilon);
		return inside ? [tile] : [];
	}
	const sides = edges(tile);
	const boundary: Edge[] = [];
	for (const edge of partition([...sides, ...nearby], pool)) {
		const [shapeLeft, shapeRight] = membership(shape, nearby, edge, pool.epsilon);
		const [tileLeft, tileRight] = membership([tile], sides, edge, pool.epsilon);
		const left = shapeLeft && tileLeft;
		const right = shapeRight && tileRight;
		if (left !== right) boundary.push(left ? edge : [edge[1], edge[0]]);
	}
	return groupComponents(trace(boundary)).flatMap((component) => {
		if (component.length === 1) return [component[0]];
		const { points, triangles } = triangulate(component, pool.epsilon);
		return triangles.map((triangle) => triangle.map((vertex) => points[vertex]));
	});
}
