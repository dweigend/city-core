/** Derives district prisms from the surviving Grid footprint and terrain elevation range. */

import { locateCell } from '../grid/cell-lookup.ts';
import { POSITION_STRIDE } from '../grid/grid-mesh.ts';
import { bounds, dot, onEdge, type Point } from '../grid/planar-geometry.ts';
import { indexEdgeStops, refineEdges } from './edge-refinement.ts';
import {
	type Bounds,
	boxPolyhedron,
	type ConvexCell,
	clipPolyhedron,
	planeTolerance,
	type Vec3
} from './polyhedron.ts';
import { edgeNormal, type GridSide, type SeamEdge, type SpaceBorders } from './seam-segments.ts';
import type { SpaceInputs } from './space-options.ts';

interface BoundaryPlane {
	readonly normal: Point;
	readonly offset: number;
	readonly tag: string;
	readonly seam?: SeamEdge;
}

/** A convex district prism, or one Grid prism of a nonconvex district. */
export interface DistrictPart {
	readonly key?: string;
	readonly bounds: Bounds;
	readonly planes: readonly BoundaryPlane[];
}

/** Surviving district domain and its finite vertical window, in meters. */
export interface DistrictDomain {
	readonly key: string;
	readonly bounds: Bounds;
	readonly parts: readonly DistrictPart[];
	readonly contains: (x: number, z: number) => boolean;
}

/** Returns one domain per occupied district selected for power cells. */
export function readDistrictDomains(
	borders: SpaceBorders,
	zones: ReadonlyMap<number, SpaceInputs>
): ReadonlyMap<number, DistrictDomain> {
	const cells = new Map<number, GridSide[]>();
	for (const side of borders.sides) {
		const district = borders.mesh.district[side.cell];
		const zone = zones.get(district);
		if (!zone || zone.pattern === 'stack') continue;
		const sides = cells.get(district) ?? [];
		sides.push(side);
		cells.set(district, sides);
	}
	const result = new Map<number, DistrictDomain>();
	const edges = new Map<number, SeamEdge>();
	borders.seams
		.flatMap((segment) => segment.edges)
		.forEach((edge) => {
			edges.set(edge.sides[0], edge);
			edges.set(edge.sides[1], edge);
		});
	cells.forEach((sides, district) => {
		const zone = zones.get(district);
		if (zone) result.set(district, districtDomain(borders, sides, district, zone, edges));
	});
	return result;
}

/** Constructs an initial prism with each exterior plane's provenance. */
export function partPolyhedron(part: DistrictPart): ConvexCell | null {
	const cell = clipDistrictPart(boxPolyhedron(part.bounds, 'bounds'), part);
	if (!cell) return null;
	const [, low, , , high] = part.bounds;
	const points = part.planes.flatMap(
		({ seam }) =>
			seam?.edge.flatMap(([x, z]): Vec3[] => [
				[x, low, z],
				[x, high, z]
			]) ?? []
	);
	return points.length ? refineEdges(cell, indexEdgeStops(points)) : cell;
}

/** Intersects a power cell with one convex footprint component. */
export function clipDistrictPart(cell: ConvexCell, part: DistrictPart): ConvexCell | null {
	let clipped: ConvexCell | null = cell;
	for (const {
		normal: [x, z],
		offset,
		tag
	} of part.planes) {
		if (!clipped) break;
		clipped = clipPolyhedron(clipped, [x, 0, z], offset, tag);
	}
	if (!clipped) return null;
	const { faces, vertices, tags } = clipped;
	return {
		...clipped,
		tags: tags.map((tag, i) => {
			if (!tag.startsWith('bounds:')) return tag;
			const side = part.planes.find((plane) =>
				faces[i].every((index) => onPlane(plane, vertices[index]))
			);
			return side?.tag ?? tag;
		})
	};
}

function districtDomain(
	borders: SpaceBorders,
	sides: readonly GridSide[],
	district: number,
	{ height, depth }: SpaceInputs,
	edges: ReadonlyMap<number, SeamEdge>
): DistrictDomain {
	const { mesh, points } = borders;
	const vertices = [...new Set(sides.map(({ start }) => start))];
	const footprint = vertices.map((index) => points[index]);
	const outer = sides.filter(
		({ twin }) => twin < 0 || mesh.district[borders.sides[twin].cell] !== district
	);
	const elevations = vertices.map((index) => mesh.position[index * POSITION_STRIDE + 1]);
	const low = elevations.reduce((min, y) => Math.min(min, y), Infinity) - depth;
	const high = elevations.reduce((max, y) => Math.max(max, y), -Infinity) + height;
	const extent = prismBounds(footprint, low, high);
	const planeForSide = (side: GridSide) => boundaryPlane(borders, side, edges.get(side.side));
	const planes = outer.map(planeForSide);
	const convex = planes.every((plane) =>
		footprint.every((point) => dot(point, plane.normal) <= plane.offset + planeTolerance)
	);
	return {
		key: mesh.districtKeys[district],
		bounds: extent,
		parts: convex
			? [{ bounds: extent, planes }]
			: columnParts(borders, sides, low, high, planeForSide),
		contains: (x, z) =>
			mesh.district[locateCell(mesh, x, z)] === district ||
			outer.some(({ start, end }) => onEdge([x, z], [points[start], points[end]], planeTolerance))
	};
}

function columnParts(
	borders: SpaceBorders,
	sides: readonly GridSide[],
	low: number,
	high: number,
	planeForSide: (side: GridSide) => BoundaryPlane
): DistrictPart[] {
	const columns = new Map<number, GridSide[]>();
	for (const side of sides) {
		const column = columns.get(side.cell) ?? [];
		column.push(side);
		columns.set(side.cell, column);
	}
	return Array.from(columns, ([index, column]) => ({
		key: borders.mesh.cellKeys[index],
		bounds: prismBounds(
			column.map(({ start }) => borders.points[start]),
			low,
			high
		),
		planes: column.map(planeForSide)
	}));
}

function boundaryPlane(
	{ points, seamKeys }: SpaceBorders,
	{ side, start, end }: GridSide,
	edge: SeamEdge | undefined
): BoundaryPlane {
	const normal = edgeNormal(points[start], points[end]);
	const seam = seamKeys.get(side);
	return {
		normal,
		offset: dot(normal, points[start]),
		tag: seam ? `seam:${seam}` : `border:${side}`,
		seam: edge
	};
}

function prismBounds(points: readonly Point[], low: number, high: number): Bounds {
	const { min, max } = bounds(points);
	return [min[0], low, min[1], max[0], high, max[1]];
}

function onPlane({ normal, offset }: BoundaryPlane, [x, , z]: Vec3): boolean {
	return Math.abs(dot(normal, [x, z]) - offset) <= planeTolerance;
}
