/** Triangulates polygons with holes and restores collinear border stops omitted by Earcut. */

import { Earcut } from 'three/src/extras/Earcut.js';
import { cornerIndices, type Point, type Shape, turn } from './planar-geometry.ts';

/** Counterclockwise vertex indices in the component's point table. */
export type Triangle = readonly [number, number, number];

export interface TriangleSide {
	/** Triangle owning this directed side. */
	readonly face: number;
	readonly start: number;
	readonly end: number;
	/** Vertex across from the side in the same face. */
	readonly opposite: number;
}

export interface Triangulation {
	/** Boundary vertices first, then any inserted interior points. */
	readonly points: Point[];
	readonly triangles: Triangle[];
}

const TRIANGLE_SIZE = 3;

/** Preserves the flattened ring indices so adjacent patterns can pin the same vertices. */
export function triangulate(shape: Shape, epsilon: number): Triangulation {
	const points = shape.flat();
	const holes: number[] = [];
	const corners: number[] = [];
	let offset = 0;
	for (const ring of shape) {
		if (offset > 0) holes.push(corners.length);
		for (const corner of cornerIndices(ring, epsilon)) corners.push(offset + corner);
		offset += ring.length;
	}
	const coordinates = corners.flatMap((vertex) => points[vertex]);
	const indices = Earcut.triangulate(coordinates, holes).map((index) => corners[index]);
	const triangles: Triangle[] = [];
	for (let i = 0; i < indices.length; i += TRIANGLE_SIZE) {
		const [first, second, third] = indices.slice(i, i + TRIANGLE_SIZE);
		const winding = turn(points[first], points[second], points[third]);
		if (winding > 0) triangles.push([first, second, third]);
		if (winding < 0) triangles.push([second, first, third]);
	}
	restoreBoundary(shape, triangles);
	return { points, triangles };
}

/** Groups directed triangle sides by their undirected vertex pair. */
export function incidence(triangles: readonly Triangle[]): Map<string, TriangleSide[]> {
	const owners = new Map<string, TriangleSide[]>();
	for (const [face, triangle] of triangles.entries()) {
		for (const [i, start] of triangle.entries()) {
			const end = triangle[(i + 1) % TRIANGLE_SIZE];
			const opposite = triangle[(i + 2) % TRIANGLE_SIZE];
			const key = pairKey(start, end);
			const sides = owners.get(key) ?? [];
			sides.push({ face, start, end, opposite });
			owners.set(key, sides);
		}
	}
	return owners;
}

/** Identifies an edge independently of traversal direction. */
export function pairKey(start: number, end: number): string {
	return start < end ? `${start}/${end}` : `${end}/${start}`;
}

/** Splits one incident face at a new vertex on its side. */
export function splitTriangle(
	{ start, end, opposite }: TriangleSide,
	vertex: number
): [Triangle, Triangle] {
	return [
		[start, vertex, opposite],
		[vertex, end, opposite]
	];
}

function restoreBoundary(shape: Shape, triangles: Triangle[]): void {
	const used = new Set(triangles.flat());
	const boundary = new Map<string, TriangleSide>();
	for (const [key, sides] of incidence(triangles)) {
		if (sides.length === 1) boundary.set(key, sides[0]);
	}
	let offset = 0;
	for (const ring of shape) {
		const vertices = ring.map((_, i) => offset + i);
		restoreRing(vertices, used, boundary, triangles);
		offset += ring.length;
	}
}

function restoreRing(
	vertices: number[],
	used: Set<number>,
	boundary: Map<string, TriangleSide>,
	triangles: Triangle[]
): void {
	const first = vertices.findIndex((vertex) => used.has(vertex));
	if (first < 0) throw new RangeError('Grid region must have a triangulable boundary');
	let start = vertices[first];
	let stops: number[] = [];
	for (let i = 1; i <= vertices.length; i++) {
		const end = vertices[(first + i) % vertices.length];
		if (!used.has(end)) {
			stops.push(end);
			continue;
		}
		if (stops.length) insertStops(boundary, triangles, start, end, stops);
		start = end;
		stops = [];
	}
}

function insertStops(
	boundary: Map<string, TriangleSide>,
	triangles: Triangle[],
	start: number,
	end: number,
	stops: number[]
): void {
	const side = boundary.get(pairKey(start, end));
	if (!side) throw new RangeError('Triangulation must preserve the district boundary');
	if (side.start === end) stops.reverse();
	let remaining = side;
	for (const vertex of stops) {
		const [first, second] = splitTriangle(remaining, vertex);
		triangles[remaining.face] = first;
		const face = triangles.push(second) - 1;
		// Adjacent boundary edges can also need stops. Keep their owning faces current.
		updateAdjacent(boundary, remaining, face, vertex);
		remaining = { ...remaining, face, start: vertex };
	}
}

function updateAdjacent(
	boundary: Map<string, TriangleSide>,
	side: TriangleSide,
	newFace: number,
	vertex: number
): void {
	const { start, end, opposite } = side;
	const following = pairKey(end, opposite);
	const preceding = pairKey(opposite, start);
	const next = boundary.get(following);
	const previous = boundary.get(preceding);
	if (next) boundary.set(following, { ...next, face: newFace, opposite: vertex });
	if (previous) boundary.set(preceding, { ...previous, opposite: vertex });
}
