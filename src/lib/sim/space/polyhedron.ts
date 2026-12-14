/** Clips convex Float64 polyhedra while preserving the generator provenance of each face. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { area, distance, mix, type Point, type Ring, turn } from '../grid/planar-geometry.ts';

export { cellMetrics, faceMetrics } from './polyhedron-metrics.ts';

/** XYZ coordinates of a point in meters or a direction. */
export type Vec3 = readonly [x: number, y: number, z: number];

/** Axis-aligned bounds as minimum XYZ followed by maximum XYZ, in meters. */
export type Bounds = readonly [number, number, number, number, number, number];

/** Vertex loops wound counterclockwise when viewed from outside. */
export interface ConvexCell {
	/** Float64 vertex coordinates in meters. */
	readonly vertices: readonly Vec3[];
	/** Outward face loops, indexing vertices. */
	readonly faces: readonly (readonly number[])[];
	/** Generator provenance, one tag per face. */
	readonly tags: readonly string[];
}

interface ClipVertices {
	readonly vertices: Vec3[];
	readonly onPlane: ReadonlySet<number>;
	readonly keep: (index: number) => number;
	readonly cut: (start: number, end: number) => number;
}

/** Distance in meters within which a vertex is treated as lying on a clip plane. */
export const planeTolerance = 1e-7;

const minimumFaceSize = 3;
const boxFaces = [
	[0, 4, 6, 2],
	[1, 3, 7, 5],
	[0, 1, 5, 4],
	[2, 6, 7, 3],
	[0, 2, 3, 1],
	[4, 5, 7, 6]
] as const;

/** Constructs a box with distinct face tags under the given prefix. */
export function boxPolyhedron(
	[minX, minY, minZ, maxX, maxY, maxZ]: Bounds,
	tagPrefix: string
): ConvexCell {
	return {
		vertices: [
			[minX, minY, minZ],
			[maxX, minY, minZ],
			[minX, maxY, minZ],
			[maxX, maxY, minZ],
			[minX, minY, maxZ],
			[maxX, minY, maxZ],
			[minX, maxY, maxZ],
			[maxX, maxY, maxZ]
		],
		faces: boxFaces,
		tags: boxFaces.map((_, i) => `${tagPrefix}:${i}`)
	};
}

/** Intersects two convex rings and returns an open ring or an empty array. */
export function clipConvexPolygon(subject: Ring, clip: Ring): Point[] {
	const clipArea = area(clip);
	if (area(subject) === 0 || clipArea === 0) return [];
	const boundary = clipArea < 0 ? [...clip].reverse() : clip;
	const result = boundary.reduce<Point[]>(
		(polygon, start, i) => keepLeft(polygon, start, boundary[(i + 1) % boundary.length]),
		[...subject]
	);
	return area(result) === 0 ? [] : result;
}

/**
 * Keeps `normal · point <= offset` for a unit normal and assigns the cap its own tag.
 * Returns null for a rejected or collapsed cell.
 *
 * @source   https://github.com/chr1shr/voro/blob/master/src/cell.cc (voronoicell_base::nplane concept; BSD-3-Clause)
 */
export function clipPolyhedron(
	cell: ConvexCell,
	normal: Vec3,
	offset: number,
	capTag: string
): ConvexCell | null {
	const direction = new Vector3(...normal);
	const point = new Vector3();
	const distance = cell.vertices.map((vertex) => {
		const signed = direction.dot(point.fromArray(vertex)) - offset;
		return Math.abs(signed) <= planeTolerance ? 0 : signed;
	});
	if (!distance.some((signed) => signed > 0)) return cell;
	if (!distance.some((signed) => signed < 0)) return null;

	const placed = placeClipVertices(cell.vertices, distance);
	const faces: number[][] = [];
	const tags: string[] = [];
	cell.faces.forEach((face, i) => {
		const clipped = clipFace(face, distance, placed);
		if (clipped.length < minimumFaceSize || clipped.every((index) => placed.onPlane.has(index)))
			return;
		faces.push(clipped);
		tags.push(cell.tags[i]);
	});
	const cap = chainCap(faces, placed.onPlane);
	return cap && { vertices: placed.vertices, faces: [...faces, cap], tags: [...tags, capTag] };
}

function clipFace(
	face: readonly number[],
	distance: readonly number[],
	placed: ClipVertices
): number[] {
	return face.flatMap((start, i) => {
		const end = face[(i + 1) % face.length];
		const kept = distance[start] <= 0 ? [placed.keep(start)] : [];
		const crosses =
			distance[start] < 0 ? distance[end] > 0 : distance[start] > 0 && distance[end] < 0;
		return crosses ? [...kept, placed.cut(start, end)] : kept;
	});
}

/** Uses one output index per original vertex or undirected cut edge. */
function placeClipVertices(points: readonly Vec3[], distance: readonly number[]): ClipVertices {
	const vertices: Vec3[] = [];
	const indices = new Map<number, number>();
	const onPlane = new Set<number>();
	const from = new Vector3();
	const to = new Vector3();
	const place = (key: number, create: () => Vec3, planar: boolean): number => {
		const index = indices.get(key) ?? vertices.push(create()) - 1;
		indices.set(key, index);
		if (planar) onPlane.add(index);
		return index;
	};
	const keep = (index: number) => place(index, () => points[index], distance[index] === 0);
	const cut = (start: number, end: number) => {
		const low = Math.min(start, end);
		const high = Math.max(start, end);
		const key = points.length + low * points.length + high;
		return place(
			key,
			() => {
				const fraction = distance[low] / (distance[low] - distance[high]);
				return from.fromArray(points[low]).lerp(to.fromArray(points[high]), fraction).toArray();
			},
			true
		);
	};
	return { vertices, onPlane, keep, cut };
}

/** Reverses the exposed plane edges of the retained faces to wind the cap outward. */
function chainCap(faces: readonly number[][], onPlane: ReadonlySet<number>): number[] | null {
	const next = new Map<number, number>();
	for (const face of faces) addCapEdges(next, face, onPlane);
	const first = next.keys().next().value;
	if (first === undefined || next.size < minimumFaceSize) return null;
	const loop = [first];
	for (let vertex = next.get(first); vertex !== undefined; vertex = next.get(vertex)) {
		if (vertex === first) return loop.length === next.size ? loop : null;
		if (loop.length >= next.size) return null;
		loop.push(vertex);
	}
	return null;
}

function addCapEdges(
	next: Map<number, number>,
	face: readonly number[],
	onPlane: ReadonlySet<number>
): void {
	face.forEach((start, i) => {
		const end = face[(i + 1) % face.length];
		if (!onPlane.has(start) || !onPlane.has(end)) return;
		if (next.get(start) === end) next.delete(start);
		else next.set(end, start);
	});
}

function keepLeft(polygon: Ring, start: Point, end: Point): Point[] {
	const tolerance = planeTolerance * distance(start, end);
	const signedArea = (point: Point) => {
		const signed = turn(start, end, point);
		return Math.abs(signed) <= tolerance ? 0 : signed;
	};
	return polygon.flatMap((point, i) => {
		const next = polygon[(i + 1) % polygon.length];
		const first = signedArea(point);
		const second = signedArea(next);
		const kept = first >= 0 ? [point] : [];
		const crosses = first < 0 ? second > 0 : first > 0 && second < 0;
		return crosses ? [...kept, mix(point, next, first / (first - second))] : kept;
	});
}
