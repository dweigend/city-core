/** Inserts existing collinear vertices into every incident face loop. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { type ConvexCell, planeTolerance, type Vec3 } from './polyhedron.ts';

const axes = [0, 1, 2] as const;
const leafSize = 12;

interface PointTree {
	readonly min: Vec3;
	readonly max: Vec3;
	readonly leaves: readonly Vec3[];
	readonly branches: readonly PointTree[];
}

/** Spatial lookup for the ordered, strictly interior vertices of an edge. */
export type EdgeStops = (start: Vec3, end: Vec3) => readonly Vec3[];

/** Indexes vertices in a spatial tree and tests those within each edge's padded bounds. */
export function indexEdgeStops(points: Iterable<Vec3>): EdgeStops {
	const unique = [...new Map(Array.from(points, (point) => [point.join(','), point])).values()];
	const tree = buildPointTree(unique);
	const cache = new Map<string, readonly Vec3[]>();
	return (start, end) => {
		const startKey = start.join(',');
		const endKey = end.join(',');
		const backwards = startKey > endKey;
		const key = backwards ? `${endKey}|${startKey}` : `${startKey}|${endKey}`;
		const stops =
			cache.get(key) ?? edgeStops(tree, backwards ? end : start, backwards ? start : end);
		cache.set(key, stops);
		return backwards && stops.length > 1 ? stops.slice().reverse() : stops;
	};
}

/** Refines a collection using only the vertices referenced by its current face loops. */
export function refineSharedEdges<Cell extends ConvexCell>(cells: readonly Cell[]): Cell[] {
	const points = cells.flatMap(({ vertices, faces }) =>
		faces.flatMap((loop) => loop.map((index) => vertices[index]))
	);
	const stops = indexEdgeStops(points);
	return cells.map((cell) => refineEdges(cell, stops));
}

/** Inserts indexed stops without changing geometry, face provenance or winding. */
export function refineEdges<Cell extends ConvexCell>(cell: Cell, stops: EdgeStops): Cell {
	const vertices = [...cell.vertices];
	const indices = new Map(vertices.map((point, index) => [point.join(','), index]));
	const place = (point: Vec3) => {
		const key = point.join(',');
		const index = indices.get(key) ?? vertices.push(point) - 1;
		indices.set(key, index);
		return index;
	};
	const faces = cell.faces.map((loop) =>
		loop.flatMap((start, i) => {
			const end = loop[(i + 1) % loop.length];
			return [start, ...stops(vertices[start], vertices[end]).map(place)];
		})
	);
	return { ...cell, vertices, faces };
}

function buildPointTree(points: Vec3[]): PointTree {
	const min = new Vector3(Infinity, Infinity, Infinity);
	const max = new Vector3(-Infinity, -Infinity, -Infinity);
	const point = new Vector3();
	for (const position of points) {
		point.fromArray(position);
		min.min(point);
		max.max(point);
	}
	const bounds = { min: min.toArray(), max: max.toArray() };
	if (points.length <= leafSize) return { ...bounds, leaves: points, branches: [] };
	const extent = max.sub(min).toArray();
	const axis = extent.indexOf(Math.max(...extent));
	points.sort((a, b) => a[axis] - b[axis]);
	const middle = points.length >>> 1;
	const branches = [buildPointTree(points.slice(0, middle)), buildPointTree(points.slice(middle))];
	return { ...bounds, leaves: [], branches };
}

function edgeStops(tree: PointTree, start: Vec3, end: Vec3): Vec3[] {
	const direction = new Vector3(...end).sub(new Vector3(...start));
	const length = direction.length();
	if (length <= 2 * planeTolerance) return [];
	const min = axes.map((axis) => Math.min(start[axis], end[axis]) - planeTolerance);
	const max = axes.map((axis) => Math.max(start[axis], end[axis]) + planeTolerance);
	const candidates: Vec3[] = [];
	collectPoints(tree, min, max, candidates);
	return collinearStops(candidates, start, direction.divideScalar(length), length);
}

function collectPoints(
	tree: PointTree,
	min: readonly number[],
	max: readonly number[],
	points: Vec3[]
): void {
	const { min: low, max: high } = tree;
	if (
		low[0] > max[0] ||
		low[1] > max[1] ||
		low[2] > max[2] ||
		high[0] < min[0] ||
		high[1] < min[1] ||
		high[2] < min[2]
	)
		return;
	if (tree.leaves.length) points.push(...tree.leaves);
	for (const branch of tree.branches) collectPoints(branch, min, max, points);
}

function collinearStops(
	points: readonly Vec3[],
	start: Vec3,
	direction: Vector3,
	length: number
): Vec3[] {
	const origin = new Vector3(...start);
	const offset = new Vector3();
	const matches: { point: Vec3; along: number }[] = [];
	for (const point of points) {
		offset.fromArray(point).sub(origin);
		const along = offset.dot(direction);
		if (along <= planeTolerance || along >= length - planeTolerance) continue;
		if (offset.addScaledVector(direction, -along).lengthSq() <= planeTolerance ** 2)
			matches.push({ point, along });
	}
	matches.sort((a, b) => a.along - b.along);
	let previous = -Infinity;
	return matches.flatMap(({ point, along }) => {
		if (along - previous <= planeTolerance) return [];
		previous = along;
		return [point];
	});
}
