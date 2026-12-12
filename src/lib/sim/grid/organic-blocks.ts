/** Builds organic quads from paired triangles, pinned boundary midpoints and relaxed interiors. */

import { rng } from '../seeded-random.ts';
import { type Chains, getChain, outline } from './border-chain.ts';
import type { Cell } from './cell-frame.ts';
import { incidence, pairKey, type Triangle } from './constrained-triangulation.ts';
import type { DistrictLoops } from './district-regions.ts';
import type { QuadValues } from './grid-options.ts';
import {
	center,
	convex,
	type Edge,
	edgeKey,
	mix,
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
}

const TRIANGLE_SPACING = 1.65;
const MINIMUM_PAIR_QUALITY = 0.18;
const ORGANIC_WEIGHT = 1.25;

type BlockSettings = Pick<QuadValues, 'cellSize' | 'organic' | 'relaxSteps'>;

/** Generates pinned blocks with component-local keys independent of the consuming pattern. */
export function organicBlocks(
	loops: DistrictLoops,
	chains: Chains,
	values: BlockSettings,
	seed: number,
	pool: PointPool
): Cell[] {
	const shape = outline(loops, chains, 'coarse');
	const boundary = pinnedMidpoints(loops, chains);
	return groupComponents(shape).flatMap((component, index) =>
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
	const { rings, pinned } = subdivide(points, faces, boundary, count);
	relaxQuads(points, rings, pinned, relaxSteps, organic);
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

function pinnedMidpoints(loops: DistrictLoops, chains: Chains): Map<string, Point> {
	const boundary = new Map<string, Point>();
	for (const edge of loops.flat()) {
		const { coarse, final } = getChain(chains, edge);
		for (let i = 1; i < coarse.length; i++) {
			const midpoint = final[2 * i - 1];
			boundary.set(edgeKey([coarse[i - 1], coarse[i]]), midpoint);
			boundary.set(edgeKey([coarse[i], coarse[i - 1]]), midpoint);
		}
	}
	return boundary;
}

function subdivide(
	points: Point[],
	faces: (readonly number[])[],
	boundary: ReadonlyMap<string, Point>,
	count: number
): Subdivision {
	const pinned = new Set(Array.from({ length: count }, (_, i) => i));
	const midpoints = new Map<string, number>();
	const rings: number[][] = [];
	function midpoint(start: number, end: number): number {
		const key = pairKey(start, end);
		const known = midpoints.get(key);
		if (known !== undefined) return known;
		const edge: Edge = [points[start], points[end]];
		const stop = boundary.get(edgeKey(edge));
		const vertex = points.push(stop ?? mix(...edge, 0.5)) - 1;
		if (stop) pinned.add(vertex);
		midpoints.set(key, vertex);
		return vertex;
	}
	for (const face of faces) {
		const middle = points.push(center(face.map((vertex) => points[vertex]))) - 1;
		const stops = face.map((vertex, i) => midpoint(vertex, face[(i + 1) % face.length]));
		for (const [i, vertex] of face.entries()) {
			rings.push([vertex, stops[i], middle, stops[(i + face.length - 1) % face.length]]);
		}
	}
	return { rings, pinned };
}
