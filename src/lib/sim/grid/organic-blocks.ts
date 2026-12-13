/** Builds organic quads from paired triangles, pinned boundary midpoints and relaxed interiors. */

import { rng } from '../seeded-random.ts';
import type { Cell } from './cell-frame.ts';
import { incidence, pairKey, type Triangle } from './constrained-triangulation.ts';
import type { QuadValues } from './grid-options.ts';
import {
	center,
	convex,
	type Edge,
	edgeKey,
	midpoint,
	type Point,
	type Ring,
	type Shape
} from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';
import { cornerQuality, jitterInterior, relaxQuads } from './quad-relaxation.ts';
import { groupComponents } from './region-boundary.ts';
import { refineTriangles } from './triangle-refinement.ts';

interface Pair {
	readonly first: number;
	readonly second: number;
	readonly ring: number[];
	readonly rank: number;
}

interface Subdivision {
	readonly rings: number[][];
	readonly pinned: Set<number>;
	readonly targets: Map<number, Point>;
}

/** Triangle spacing relative to the target cell size. */
const TRIANGLE_SPACING = 1.65;
/** Smallest acceptable signed corner sine for a merged quad. */
const MINIMUM_PAIR_QUALITY = 0.18;
/** Scale of seeded variation when ranking adjacent triangle pairs. */
const ORGANIC_WEIGHT = 1.25;

type BlockSettings = Pick<QuadValues, 'cellSize' | 'organic' | 'relaxSteps'>;

/** Generates pinned blocks with component-local keys independent of the consuming pattern. */
export function organicBlocks(
	shape: Shape,
	values: BlockSettings,
	seed: number,
	pool: PointPool
): Cell[] {
	const boundary = new Map<string, Point>();
	const coarse = shape.map((ring) =>
		ring.filter((start, i) => {
			if (i % 2) return false;
			const end = ring[(i + 2) % ring.length];
			boundary.set(edgeKey([start, end]), ring[i + 1]);
			boundary.set(edgeKey([end, start]), ring[i + 1]);
			return true;
		})
	);
	return groupComponents(coarse).flatMap((component, index) =>
		fillComponent(component, index, boundary, values, seed, pool)
	);
}

function fillComponent(
	component: Shape,
	index: number,
	boundary: ReadonlyMap<string, Point>,
	values: BlockSettings,
	seed: number,
	pool: PointPool
): Cell[] {
	const { cellSize, organic, relaxSteps } = values;
	const count = component.reduce((sum, ring) => sum + ring.length, 0);
	const { points, triangles } = refineTriangles(
		component,
		cellSize * TRIANGLE_SPACING,
		pool.epsilon
	);
	jitterInterior(points, triangles, count, organic, seed, index);
	const faces = pairTriangles(points, triangles, organic, seed, index);
	const { rings, pinned, targets } = subdivide(points, faces, boundary, count);
	relaxQuads(points, rings, pinned, relaxSteps, organic, targets);
	return rings.map((ring) => ({
		key: `${index}/${ring[0]}/${ring[1]}/${ring[3]}`,
		ring: ring.map((vertex) => pool.weld(points[vertex]))
	}));
}

function pairTriangles(
	points: Ring,
	triangles: Triangle[],
	organic: number,
	seed: number,
	component: number
): (readonly number[])[] {
	const candidates: Pair[] = [];
	for (const [key, [left, right]] of incidence(triangles)) {
		if (!right) continue;
		const ring = [left.start, right.opposite, left.end, left.opposite];
		const corners = ring.map((vertex) => points[vertex]);
		const score = cornerQuality(corners);
		if (score < MINIMUM_PAIR_QUALITY || !convex(corners)) continue;
		const bias = rng(seed, `${component}/pair/${key}`)() * ORGANIC_WEIGHT;
		candidates.push({ first: left.face, second: right.face, ring, rank: score + organic * bias });
	}
	const used = new Set<number>();
	const faces: (readonly number[])[] = [];
	for (const { first, second, ring } of candidates.sort(
		(first, second) => second.rank - first.rank
	)) {
		if (used.has(first) || used.has(second)) continue;
		used.add(first).add(second);
		faces.push(ring);
	}
	return faces.concat(triangles.filter((_, i) => !used.has(i)));
}

function subdivide(
	points: Point[],
	faces: (readonly number[])[],
	boundary: ReadonlyMap<string, Point>,
	count: number
): Subdivision {
	const pinnedVertices = new Set(Array.from({ length: count }, (_, i) => i));
	const targets = new Map<number, Point>();
	const midpoints = new Map<string, number>();
	const rings: number[][] = [];
	function splitIndex(start: number, end: number): number {
		const key = pairKey(start, end);
		const known = midpoints.get(key);
		if (known !== undefined) return known;
		const edge: Edge = [points[start], points[end]];
		const target = boundary.get(edgeKey(edge));
		const vertex = points.push(midpoint(...edge)) - 1;
		if (target) {
			pinnedVertices.add(vertex);
			targets.set(vertex, target);
		}
		midpoints.set(key, vertex);
		return vertex;
	}
	for (const face of faces) {
		const middle = points.push(center(face.map((vertex) => points[vertex]))) - 1;
		const stops = face.map((vertex, i) => splitIndex(vertex, face[(i + 1) % face.length]));
		appendQuads(rings, face, stops, middle);
	}
	return { rings, pinned: pinnedVertices, targets };
}

/** Each corner forms one quad with the two adjacent edge stops and the face center. */
function appendQuads(
	rings: number[][],
	face: readonly number[],
	stops: readonly number[],
	middle: number
): void {
	for (const [i, vertex] of face.entries()) {
		rings.push([vertex, stops[i], middle, stops[(i + face.length - 1) % face.length]]);
	}
}
