/** Clips lattice tiles, authored parcels and Voronoi cells to the same district boundary. */

import type { Cell } from './cell-frame.ts';
import { triangulate } from './constrained-triangulation.ts';
import {
	bounds,
	type Edge,
	edges,
	intersection,
	onEdge,
	overlaps,
	type Point,
	parameter,
	type Ring,
	type Shape
} from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';
import { groupComponents, membership, partition, trace } from './region-boundary.ts';

/** Padding in weld radii for clip bounds computed in a pattern’s local coordinates. */
export const CLIP_PADDING = 2;

/** Finds interior contacts as fractions of a directed segment. */
export function edgeStops(edge: Edge, sides: readonly Edge[], epsilon: number): number[] {
	const stops: number[] = [];
	for (const side of sides) {
		const [start] = side;
		if (onEdge(start, edge, epsilon)) stops.push(parameter(start, edge));
		const point = intersection(edge, side, epsilon);
		if (point) stops.push(parameter(point, edge));
	}
	return stops.filter((stop) => stop > 0 && stop < 1);
}

/** Appends a deterministic piece index to each clipped tile address. */
export function clipTiles(
	tiles: Iterable<Cell>,
	shape: Shape,
	pool: PointPool,
	world: (point: Point) => Point = (point) => pool.weld(point)
): Cell[] {
	const clip = districtClipper(shape, pool);
	const cells: Cell[] = [];
	for (const tile of tiles) {
		const pieces = clip(tile.ring.map(world));
		appendPieces(cells, tile.key, pieces);
	}
	return cells;
}

/** Caches the district's edge bounds across all tiles of a pass. */
export function districtClipper(shape: Shape, pool: PointPool): (tile: Ring) => Ring[] {
	const border = shape.flatMap(edges).map((edge) => ({ edge, box: bounds(edge) }));
	return (tile) => {
		const box = bounds(tile);
		const nearby = border
			.filter((side) => overlaps(box, side.box, pool.epsilon))
			.map((side) => side.edge);
		return clipTile(tile, shape, nearby, pool);
	};
}

function clipTile(tile: Ring, shape: Shape, nearby: Edge[], pool: PointPool): Ring[] {
	if (!nearby.length) {
		const [inside] = membership(shape, [], [tile[0], tile[2]], pool.epsilon);
		return inside ? [tile] : [];
	}
	const sides = edges(tile);
	const boundary: Edge[] = [];
	for (const { edge, sources } of partition([...sides, ...nearby], pool)) {
		const [shapeLeft, shapeRight] = membership(shape, nearby, edge, pool.epsilon, sources);
		const [tileLeft, tileRight] = membership([tile], sides, edge, pool.epsilon, sources);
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

function appendPieces(cells: Cell[], key: string, pieces: Shape): void {
	for (const [i, ring] of pieces.entries()) cells.push({ key: `${key}/${i}`, ring });
}
