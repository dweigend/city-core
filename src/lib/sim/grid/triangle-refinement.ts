/** Grades interior triangle density to the border spacing without moving negotiated stops. */

import {
	incidence,
	splitTriangle,
	type Triangle,
	type TriangleSide,
	type Triangulation,
	triangulate
} from './constrained-triangulation.ts';
import { distance, mix, type Point, type Ring, type Shape, turn } from './planar-geometry.ts';

interface Candidate {
	readonly sides: TriangleSide[];
	readonly length: number;
}

const MAX_TRIANGLES = 20000;
const FLIP_PASSES = 12;
const MINIMUM_GAIN = 1e-6;
const MINIMUM_SPACING_RATIO = 0.55;

/** Bisects only interior edges and improves the worst triangle of each neighboring pair. */
export function refineTriangles(shape: Shape, spacing: number, epsilon: number): Triangulation {
	const initial = triangulate(shape, epsilon);
	const { points } = initial;
	let { triangles } = initial;
	const local = shape.flatMap((ring) =>
		ring.map((point, i) =>
			Math.max(
				distance(point, ring[(i + 1) % ring.length]),
				distance(point, ring[(i + ring.length - 1) % ring.length])
			)
		)
	);
	while (triangles.length <= MAX_TRIANGLES) {
		improveAngles(points, triangles);
		const candidates = longEdges(points, triangles, spacing, local);
		if (!candidates.length) return { points, triangles };
		triangles = bisectEdges(points, triangles, candidates);
	}
	throw new RangeError('Increase cellSize for this quad district');
}

function longEdges(
	points: Ring,
	triangles: Triangle[],
	spacing: number,
	local: number[]
): Candidate[] {
	const candidates: Candidate[] = [];
	for (const sides of incidence(triangles).values()) {
		if (sides.length !== 2) continue;
		const { start, end } = sides[0];
		const length = distance(points[start], points[end]);
		const boundarySize = Math.min(spacing, local[start] ?? spacing, local[end] ?? spacing);
		const limit = Math.max(spacing * MINIMUM_SPACING_RATIO, boundarySize);
		if (length > limit) candidates.push({ sides, length });
	}
	return candidates.sort((first, second) => second.length - first.length);
}

function bisectEdges(points: Point[], triangles: Triangle[], candidates: Candidate[]): Triangle[] {
	const splits = new Map<number, Triangle[]>();
	for (const { sides } of candidates) {
		if (sides.some(({ face }) => splits.has(face))) continue;
		const { start, end } = sides[0];
		const vertex = points.push(mix(points[start], points[end], 0.5)) - 1;
		for (const side of sides) splits.set(side.face, splitTriangle(side, vertex));
	}
	return triangles.flatMap((triangle, i) => splits.get(i) ?? [triangle]);
}

function improveAngles(points: Ring, triangles: Triangle[]): void {
	for (let pass = 0; pass < FLIP_PASSES; pass++) {
		if (!flipDiagonals(points, triangles)) return;
	}
}

function flipDiagonals(points: Ring, triangles: Triangle[]): boolean {
	const changed = new Set<number>();
	for (const [left, right] of incidence(triangles).values()) {
		if (!right || changed.has(left.face) || changed.has(right.face)) continue;
		const first: Triangle = [left.opposite, left.start, right.opposite];
		const second: Triangle = [right.opposite, left.end, left.opposite];
		const before = Math.min(
			triangleQuality(points, triangles[left.face]),
			triangleQuality(points, triangles[right.face])
		);
		const after = Math.min(triangleQuality(points, first), triangleQuality(points, second));
		if (after <= before + MINIMUM_GAIN) continue;
		triangles[left.face] = first;
		triangles[right.face] = second;
		changed.add(left.face).add(right.face);
	}
	return changed.size > 0;
}

function triangleQuality(points: Ring, [first, second, third]: Triangle): number {
	const start = points[first];
	const middle = points[second];
	const end = points[third];
	const squaredLengthSum =
		distance(start, middle) ** 2 + distance(middle, end) ** 2 + distance(end, start) ** 2;
	return turn(start, middle, end) / squaredLengthSum;
}
