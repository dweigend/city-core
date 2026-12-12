/** Decomposes clipped polygons into convex local frames while preserving every seam stop. */

import {
	area,
	contains,
	convex,
	cornerIndices,
	type Edge,
	edges,
	intersection,
	mix,
	onEdge,
	type Ring
} from './planar-geometry.ts';

export interface Cell {
	/** Pattern-local address before adding the district path. */
	readonly key: string;
	/** Ordered XZ vertices, including collinear stops. */
	readonly ring: Ring;
}

export interface FramedCell extends Cell {
	/** Ring offsets in UV order. Triangles repeat the third corner. */
	readonly corners: readonly [number, number, number, number];
}

interface Cut {
	readonly pieces: readonly [Ring, Ring];
	readonly score: number;
	readonly smallerArea: number;
}

const CONCAVITY_PENALTY = 2;

/** Recursively cuts along interior diagonals, preferring balanced convex pieces. */
export function frameCell({ key, ring }: Cell, epsilon: number): FramedCell[] {
	const corners = cornerIndices(ring, epsilon);
	if (corners.length < 3) throw new RangeError('Grid cell must have at least three true corners');
	if (corners.length <= 4 && convex(corners.map((index) => ring[index]))) {
		const [first, second, third, fourth = third] = corners;
		return [{ key, ring, corners: [first, second, third, fourth] }];
	}
	const cut = chooseCut(ring, corners, epsilon);
	return cut.pieces.flatMap((piece, i) => frameCell({ key: `${key}/${i}`, ring: piece }, epsilon));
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
	for (const [i, start] of corners.entries()) {
		const limit = i === 0 ? corners.length - 1 : corners.length;
		for (let j = i + 2; j < limit; j++) yield [start, corners[j]];
	}
}

function canSplit(ring: Ring, start: number, end: number, epsilon: number): boolean {
	const diagonal: Edge = [ring[start], ring[end]];
	if (!contains(ring, mix(...diagonal, 0.5))) return false;
	if (ring.some((point, i) => i !== start && i !== end && onEdge(point, diagonal, epsilon)))
		return false;
	return edges(ring).every(
		(side) =>
			side.includes(ring[start]) ||
			side.includes(ring[end]) ||
			!intersection(diagonal, side, epsilon)
	);
}
