/** Moves interior vertices toward square cells while preserving every incident face's orientation. */

import { rng } from '../seeded-random.ts';
import { center, distance, mix, type Point, type Ring, subtract, turn } from './planar-geometry.ts';

type Faces = readonly (readonly number[])[];

const JITTER_SCALE = 0.68;
const MINIMUM_JITTER = 0.45;
const TRIANGLE_FLOOR = 0.025;
const STEP_SIZE = 0.66;
const MINIMUM_STEP = 0.02;
const QUALITY_FLOOR = 0.16;
const RETAINED_QUALITY = 0.85;
const ANCHOR_WEIGHT = 0.62;
const QUARTER_TURNS = 4;

/** Smallest signed sine of the corner angles. A square scores one. */
export function cornerQuality(ring: Ring): number {
	return Math.min(
		...ring.map((start, i) => {
			const middle = ring[(i + 1) % ring.length];
			const end = ring[(i + 2) % ring.length];
			return turn(start, middle, end) / (distance(start, middle) * distance(middle, end));
		})
	);
}

/** Jitters interior triangle vertices with one stable random stream per component and vertex. */
export function jitterInterior(
	points: Point[],
	triangles: Faces,
	boundaryCount: number,
	organic: number,
	seed: number,
	component: number
): void {
	if (!organic) return;
	const incident = incidentFaces(points, triangles);
	for (let vertex = boundaryCount; vertex < points.length; vertex++) {
		const faces = incident[vertex];
		const [x, z] = points[vertex];
		const neighbors = faces.flat().filter((index) => index !== vertex);
		const spacing = Math.min(...neighbors.map((index) => distance(points[index], points[vertex])));
		const random = rng(seed, `${component}/jitter/${vertex}`);
		const angle = random() * Math.PI * 2;
		const fraction = MINIMUM_JITTER + (1 - MINIMUM_JITTER) * random();
		const offset = spacing * organic * JITTER_SCALE * fraction;
		const target: Point = [x + Math.cos(angle) * offset, z + Math.sin(angle) * offset];
		moveVertex(points, vertex, target, faces, TRIANGLE_FLOOR);
	}
}

/** Relaxes movable vertices, retaining more of the initial shape as organic increases. */
export function relaxQuads(
	points: Point[],
	faces: Faces,
	pinned: ReadonlySet<number>,
	steps: number,
	organic: number,
	boundary: ReadonlyMap<number, Point>
): void {
	const incident = incidentFaces(points, faces);
	pinSplits(points, boundary, incident);
	const anchors = [...points];
	const floors = incident.map((neighbors) =>
		Math.min(
			QUALITY_FLOOR,
			...neighbors.map(
				(face) => RETAINED_QUALITY * cornerQuality(face.map((index) => points[index]))
			)
		)
	);
	if (floors.some((floor) => floor <= 0 || !Number.isFinite(floor))) {
		throw new RangeError('Grid quad faces must be strictly convex');
	}
	const movable = points.map((_, vertex) => vertex).filter((vertex) => !pinned.has(vertex));
	for (let step = 0; step < steps; step++) {
		const targets = squareTargets(points, faces);
		for (const vertex of movable) {
			const goal = mix(center(targets[vertex]), anchors[vertex], organic * ANCHOR_WEIGHT);
			const target = mix(points[vertex], goal, STEP_SIZE);
			moveVertex(points, vertex, target, incident[vertex], floors[vertex]);
		}
	}
}

function pinSplits(points: Point[], boundary: ReadonlyMap<number, Point>, incident: Faces[]): void {
	// A strongly asymmetric split can fold a corner. Keep its midpoint in that case.
	for (const [vertex, target] of boundary) {
		const middle = points[vertex];
		points[vertex] = target;
		if (!incident[vertex].every((face) => cornerQuality(face.map((i) => points[i])) > 0))
			points[vertex] = middle;
	}
}

function incidentFaces(points: Ring, faces: Faces): Faces[] {
	const incident = points.map((): (readonly number[])[] => []);
	for (const face of faces) {
		for (const vertex of face) incident[vertex].push(face);
	}
	return incident;
}

function moveVertex(
	points: Point[],
	vertex: number,
	target: Point,
	incident: Faces,
	floor: number
): void {
	const original = points[vertex];
	for (let scale = 1; scale >= MINIMUM_STEP; scale /= 2) {
		points[vertex] = mix(original, target, scale);
		if (incident.every((face) => cornerQuality(face.map((index) => points[index])) >= floor))
			return;
	}
	points[vertex] = original;
}

function squareTargets(points: Ring, faces: Faces): Point[][] {
	const targets = points.map((): Point[] => []);
	for (const face of faces) {
		const corners = face.map((vertex) => points[vertex]);
		const middle = center(corners);
		// Align every corner to the first, then rotate the mean back into each quadrant.
		const mean = center(
			corners.map((point, i) => rotate(subtract(point, middle), QUARTER_TURNS - i))
		);
		for (const [i, vertex] of face.entries()) {
			const [x, z] = rotate(mean, i);
			targets[vertex].push([middle[0] + x, middle[1] + z]);
		}
	}
	return targets;
}

function rotate([x, z]: Point, count: number): Point {
	const directions: Ring = [
		[x, z],
		[-z, x],
		[-x, -z],
		[z, -x]
	];
	return directions[count % QUARTER_TURNS];
}
