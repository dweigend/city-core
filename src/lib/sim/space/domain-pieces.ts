/** Splits conformal 2D region polygons into 3D vertical bands and clips Voronoi cells to them. */

import { Box3 } from 'three/src/math/Box3.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import type { GridMesh } from '../grid/grid-mesh.ts';
import { meshPoints } from '../grid/mesh-boundary.ts';
import { bounds as bounds2D, type Point, subtract } from '../grid/planar-geometry.ts';
import { buildRegionPolygons, type RegionPolygon } from './footprint-polygons.ts';
import {
	type Bounds,
	type ConvexCell,
	clipPolyhedron,
	planeTolerance,
	type Vec3
} from './polyhedron.ts';
import type { PowerZone } from './power-sites.ts';

interface PieceWall {
	readonly normal: Vec3;
	readonly offset: number;
	readonly edgeKey: string;
	readonly shared: boolean;
}

/** One conformal convex 3D domain piece inside a single vertical band. */
export interface DomainPiece {
	readonly index: number;
	readonly polygonId: number;
	readonly band: number;
	readonly box: Box3;
	readonly districts: ReadonlySet<number>;
	readonly walls: readonly PieceWall[];
	readonly bottomShared: boolean;
	readonly topShared: boolean;
}

const up: Vec3 = [0, 1, 0];
const down: Vec3 = [0, -1, 0];

/** Builds conformal convex 3D clip pieces covering the exact union of all active zones. */
export function buildDomainPieces(mesh: GridMesh, zones: readonly PowerZone[]): DomainPiece[] {
	const points = meshPoints(mesh);
	const polygons = buildRegionPolygons(mesh, zones, points);
	const sorted = polygons.flatMap(({ low, high }) => [low, high]).sort((a, b) => a - b);
	const planes = sorted.filter((value, i) => i === 0 || value - sorted[i - 1] > planeTolerance);
	const pieces: DomainPiece[] = [];
	for (let band = 0; band < planes.length - 1; band++) {
		appendBand(pieces, polygons, band, planes[band], planes[band + 1], points);
	}
	return pieces;
}

/** Clips one global Voronoi cell against every overlapping 3D domain piece. */
export function clipCellToPieces(
	cell: ConvexCell,
	siteKey: string,
	pieces: readonly DomainPiece[]
): { readonly cell: ConvexCell; readonly piece: DomainPiece }[] {
	const box = cellBox(cell.vertices).expandByScalar(planeTolerance);
	const multi = pieces.length > 1;
	const clipped: { readonly cell: ConvexCell; readonly piece: DomainPiece }[] = [];
	for (const piece of pieces) {
		if (!box.intersectsBox(piece.box)) continue;
		const fragment = clipToPiece(cell, siteKey, piece, multi);
		if (fragment) clipped.push({ cell: fragment, piece });
	}
	return clipped;
}

/** Computes the union bounding box of all 3D domain pieces. */
export function domainBounds(pieces: readonly DomainPiece[]): Bounds {
	const union = new Box3();
	for (const { box } of pieces) union.union(box);
	return [...union.min.toArray(), ...union.max.toArray()];
}

function clipToPiece(
	cell: ConvexCell,
	siteKey: string,
	piece: DomainPiece,
	multi: boolean
): ConvexCell | null {
	const { min, max } = piece.box;
	if (max.x <= min.x || max.z <= min.z || max.y <= min.y) return null;
	const prefixed = multi
		? {
				...cell,
				tags: cell.tags.map((tag) =>
					tag.startsWith('power:') ? `power:${piece.index}:${tag.slice('power:'.length)}` : tag
				)
			}
		: cell;
	const topTag = piece.topShared
		? `floor:band:${piece.polygonId}:${piece.band + 1}:${siteKey}`
		: 'border:ceiling';
	const bottomTag = piece.bottomShared
		? `floor:band:${piece.polygonId}:${piece.band}:${siteKey}`
		: 'border:floor';
	let current = clipPolyhedron(prefixed, up, max.y, topTag);
	if (current) current = clipPolyhedron(current, down, -min.y, bottomTag);
	for (const wall of piece.walls) {
		if (!current) return null;
		const tag = wall.shared ? `wall:${piece.band}:${wall.edgeKey}:${siteKey}` : 'border:wall';
		current = clipPolyhedron(current, wall.normal, wall.offset, tag);
	}
	return current;
}

function appendBand(
	pieces: DomainPiece[],
	polygons: readonly RegionPolygon[],
	band: number,
	low: number,
	high: number,
	points: readonly Point[]
): void {
	const active = polygons.filter(
		(polygon) => polygon.low <= low + planeTolerance && polygon.high >= high - planeTolerance
	);
	const edgeCounts = countUndirectedEdges(active);
	for (const polygon of active) {
		pieces.push(createPiece(pieces.length, polygon, band, low, high, points, edgeCounts));
	}
}

function createPiece(
	index: number,
	polygon: RegionPolygon,
	band: number,
	low: number,
	high: number,
	points: readonly Point[],
	edgeCounts: ReadonlyMap<string, number>
): DomainPiece {
	const { min, max } = bounds2D(polygon.vertices.map((vertex) => points[vertex]));
	const walls: PieceWall[] = polygon.vertices.map((u, i) => {
		const v = polygon.vertices[(i + 1) % polygon.vertices.length];
		const [dx, dz] = subtract(points[v], points[u]);
		const length = Math.hypot(dx, dz);
		const normal: Vec3 = [dz / length, 0, -dx / length];
		const edgeKey = undirectedKey(u, v);
		return {
			normal,
			offset: normal[0] * points[u][0] + normal[2] * points[u][1],
			edgeKey,
			shared: (edgeCounts.get(edgeKey) ?? 0) > 1
		};
	});
	return {
		index,
		polygonId: polygon.id,
		band,
		box: new Box3(new Vector3(min[0], low, min[1]), new Vector3(max[0], high, max[1])),
		districts: polygon.districts,
		walls,
		bottomShared: polygon.low < low - planeTolerance,
		topShared: polygon.high > high + planeTolerance
	};
}

function countUndirectedEdges(polygons: readonly RegionPolygon[]): Map<string, number> {
	const counts = new Map<string, number>();
	for (const { vertices } of polygons) {
		vertices.forEach((u, i) => {
			const key = undirectedKey(u, vertices[(i + 1) % vertices.length]);
			counts.set(key, (counts.get(key) ?? 0) + 1);
		});
	}
	return counts;
}

function undirectedKey(first: number, second: number): string {
	return first < second ? `${first}:${second}` : `${second}:${first}`;
}

function cellBox(vertices: readonly Vec3[]): Box3 {
	const box = new Box3();
	const point = new Vector3();
	for (const vertex of vertices) box.expandByPoint(point.fromArray(vertex));
	return box;
}
