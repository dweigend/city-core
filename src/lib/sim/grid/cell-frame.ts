/** Builds local frames for clipped polygons while preserving every seam stop. */

import {
	area,
	bounds,
	contains,
	convex,
	cornerIndices,
	distance,
	dot,
	type Edge,
	edges,
	intersection,
	midpoint,
	onEdge,
	type Point,
	type Ring
} from './planar-geometry.ts';

export interface Cell {
	/** Pattern-local address before adding the district path. */
	readonly key: string;
	/** Ordered XZ vertices, including collinear stops. */
	readonly ring: Ring;
}

export interface FramedCell extends Cell {
	/** Planar frame in UV order. Triangles repeat the third corner. */
	readonly frame: readonly [Point, Point, Point, Point];
}

interface Cut {
	readonly pieces: readonly [Ring, Ring];
	readonly score: number;
	readonly smallerArea: number;
}

/** Divides only genuine reentrant cuts of the district outline, before fitting the border. */
export function convexParts(cell: Cell, epsilon: number): Cell[] {
	const { key, ring } = cell;
	const corners = cornerIndices(ring, epsilon);
	if (convex(corners.map((index) => ring[index]))) return [cell];
	const cut = chooseCut(ring, corners, epsilon);
	return cut.pieces.flatMap((piece, i) =>
		convexParts({ key: `${key}/${i}`, ring: piece }, epsilon)
	);
}

/** Frames the final ring without introducing any edges after seam negotiation. */
export function frameCell({ key, ring }: Cell, epsilon: number): FramedCell {
	const shape = cornerIndices(ring, epsilon).map((i) => ring[i]);
	if (shape.length < 3) throw new RangeError('Grid cell must have at least three true corners');
	const [first, second, third, fourth = third] = shape;
	const frame: FramedCell['frame'] =
		shape.length <= 4 && convex(shape)
			? [first, second, third, fourth]
			: boundingFrame(shape, epsilon);
	return { key, ring, frame };
}

/** Penalty for a diagonal leaving a concave piece. */
const CONCAVITY_PENALTY = 2;

function boundingFrame(shape: Ring, epsilon: number): FramedCell['frame'] {
	// Keep the first of equally long edges stable across Float32 rounding.
	const [start, end] = edges(shape).reduce((best, edge) =>
		distance(...edge) > distance(best[0], best[1]) + epsilon ? edge : best
	);
	const length = distance(start, end);
	const along: Point = [(end[0] - start[0]) / length, (end[1] - start[1]) / length];
	const across: Point = [-along[1], along[0]];
	const { min, max } = bounds(shape.map((point) => [dot(point, along), dot(point, across)]));
	const world = (u: number, v: number): Point => [
		u * along[0] + v * across[0],
		u * along[1] + v * across[1]
	];
	return [
		world(min[0], min[1]),
		world(max[0], min[1]),
		world(max[0], max[1]),
		world(min[0], max[1])
	];
}

function chooseCut(ring: Ring, corners: number[], epsilon: number): Cut {
	const candidates: Cut[] = [];
	for (const [start, end] of diagonals(corners)) {
		if (!canSplit(ring, start, end, epsilon)) continue;
		const pieces: [Ring, Ring] = [
			ring.slice(start, end + 1),
			[...ring.slice(end), ...ring.slice(0, start + 1)]
		];
		const smallerArea = Math.min(...pieces.map(area));
		if (smallerArea <= 0) continue;
		const shapes = pieces.map((piece) =>
			cornerIndices(piece, epsilon).map((index) => piece[index])
		);
		const largest = Math.max(...shapes.map((shape) => shape.length));
		const concave = shapes.filter((shape) => !convex(shape)).length;
		candidates.push({ pieces, smallerArea, score: largest + concave * CONCAVITY_PENALTY });
	}
	if (!candidates.length) throw new RangeError('Grid cell must admit an interior diagonal');
	return candidates.sort(
		(first, second) => first.score - second.score || second.smallerArea - first.smallerArea
	)[0];
}

function* diagonals(corners: number[]): Generator<[number, number]> {
	for (const i of corners.keys()) yield* diagonalsFrom(corners, i);
}

/** Skip both incident sides, including the closing edge at the first corner. */
function* diagonalsFrom(corners: readonly number[], i: number): Generator<[number, number]> {
	const limit = i === 0 ? corners.length - 1 : corners.length;
	for (let j = i + 2; j < limit; j++) yield [corners[i], corners[j]];
}

function canSplit(ring: Ring, start: number, end: number, epsilon: number): boolean {
	const diagonal: Edge = [ring[start], ring[end]];
	if (!contains(ring, midpoint(...diagonal))) return false;
	if (ring.some((point, i) => i !== start && i !== end && onEdge(point, diagonal, epsilon)))
		return false;
	return edges(ring).every(
		(side) =>
			side.includes(ring[start]) ||
			side.includes(ring[end]) ||
			!intersection(diagonal, side, epsilon)
	);
}
