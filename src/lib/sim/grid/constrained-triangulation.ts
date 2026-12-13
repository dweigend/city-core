/** Triangulates polygons with holes and restores collinear border stops omitted by Earcut. */

import { Earcut } from 'three/src/extras/Earcut.js';
import {
	cornerIndices,
	type Edge,
	interiorPoints,
	type Point,
	parameter,
	type Ring,
	type Shape,
	turn
} from './planar-geometry.ts';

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

/** Number of indices per Earcut face. */
const TRIANGLE_SIZE = 3;

/** Preserves the flattened ring indices so adjacent patterns can pin the same vertices. */
export function triangulate(shape: Shape, epsilon: number): Triangulation {
	const points = shape.flat();
	const holes: number[] = [];
	const corners: number[] = [];
	let offset = 0;
	for (const ring of shape) {
		if (offset > 0) holes.push(corners.length);
		appendCorners(corners, ring, offset, epsilon);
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
	restoreBoundary(shape, points, triangles, epsilon);
	return { points, triangles };
}

/** Groups directed triangle sides by their undirected vertex pair. */
export function incidence(triangles: readonly Triangle[]): Map<string, TriangleSide[]> {
	const owners = new Map<string, TriangleSide[]>();
	for (const [face, triangle] of triangles.entries()) indexTriangle(owners, face, triangle);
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

// A hole bridge can span vertices already used on a different triangle.
function restoreBoundary(shape: Shape, points: Ring, triangles: Triangle[], epsilon: number): void {
	const required = new Set<string>();
	let offset = 0;
	for (const ring of shape) {
		requireRing(required, offset, ring.length);
		offset += ring.length;
	}
	const boundary = new Map<string, TriangleSide>();
	const owners = incidence(triangles);
	for (const [key, sides] of owners) {
		if (sides.length === 1 && !required.has(key)) boundary.set(key, sides[0]);
	}
	if (boundary.size) splitBridges(points, triangles, boundary, epsilon);
	verifyIncidence(required, boundary.size ? incidence(triangles) : owners);
}

function verifyIncidence(required: Set<string>, owners: Map<string, TriangleSide[]>): void {
	for (const [key, sides] of owners) {
		const count = required.delete(key) ? 1 : 2;
		if (sides.length !== count || (count === 2 && sides[0].start !== sides[1].end))
			throw new RangeError('Grid triangulation has invalid incidence');
	}
	if (required.size) throw new RangeError('Triangulation must preserve the district boundary');
}

function splitBridges(
	points: Ring,
	triangles: Triangle[],
	boundary: Map<string, TriangleSide>,
	epsilon: number
): void {
	const indices = new Map(points.map((point, index) => [point, index]));
	const sorted = [...indices.keys()].sort((first, second) => first[0] - second[0]);
	boundary.forEach((side) => {
		const edge: Edge = [points[side.start], points[side.end]];
		const stops = [...interiorPoints(edge, sorted, epsilon)];
		stops.sort((first, second) => parameter(first, edge) - parameter(second, edge));

		let remaining = side;
		for (const point of stops) {
			const vertex = indices.get(point);
			if (vertex === undefined) throw new RangeError('Grid boundary vertex must have an index');
			const [first, second] = splitTriangle(remaining, vertex);
			triangles[remaining.face] = first;
			const face = triangles.push(second) - 1;
			// Adjacent boundary edges can also need stops. Keep their owning faces current.
			updateAdjacent(boundary, remaining, face, vertex);
			remaining = { ...remaining, face, start: vertex };
		}
	});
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

function appendCorners(corners: number[], ring: Ring, offset: number, epsilon: number): void {
	for (const corner of cornerIndices(ring, epsilon)) corners.push(offset + corner);
}

function requireRing(required: Set<string>, offset: number, count: number): void {
	for (let i = 0; i < count; i++) required.add(pairKey(offset + i, offset + ((i + 1) % count)));
}

function indexTriangle(
	owners: Map<string, TriangleSide[]>,
	face: number,
	triangle: Triangle
): void {
	for (const [i, start] of triangle.entries()) {
		const end = triangle[(i + 1) % TRIANGLE_SIZE];
		const opposite = triangle[(i + 2) % TRIANGLE_SIZE];
		const key = pairKey(start, end);
		const sides = owners.get(key) ?? [];
		sides.push({ face, start, end, opposite });
		owners.set(key, sides);
	}
}
