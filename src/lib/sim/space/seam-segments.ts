/** Extracts oriented local seam frames from reciprocal Grid half-edges. */

import { classifyEdges, EDGE_CLASS_INTERIOR, EDGE_CLASS_SEAM } from '../grid/edge-classes.ts';
import type { GridMesh } from '../grid/grid-mesh.ts';
import { meshPoints, meshSides } from '../grid/mesh-boundary.ts';
import { distance, dot, type Edge, type Point, subtract } from '../grid/planar-geometry.ts';
import { planeTolerance } from './polyhedron.ts';

/** Grid topology read once when building a Space snapshot. */
export interface SpaceBorders {
	readonly mesh: GridMesh;
	readonly roles: Uint8Array;
	readonly points: readonly Point[];
	readonly sides: readonly GridSide[];
	readonly seams: readonly SeamSegment[];
	readonly seamKeys: ReadonlyMap<number, string>;
}

/** Directed half-edge of a Grid ring. */
export type GridSide = ReturnType<typeof meshSides> extends Iterable<infer Side> ? Side : never;

/** An atomic interval in the Grid seam and its canonical half-edge index. */
export interface SeamEdge {
	/** Lower of the reciprocal Grid half-edge indices, shared by both owners. */
	readonly index: number;
	/** Endpoints in segment order, in world XZ meters. */
	readonly edge: Edge;
	/** The two reciprocal Grid half-edges. */
	readonly sides: readonly [number, number];
}

/** Frame of a shared vertical plane, oriented outward from the first owner. */
export interface SeamSegment {
	readonly key: string;
	readonly districts: readonly [number, number];
	/** Grid column keys when the segment joins convex pieces within one district. */
	readonly parts?: readonly [string, string];
	readonly origin: Point;
	readonly tangent: Point;
	readonly normal: Point;
	readonly length: number;
	/** Grid intervals ordered along the segment tangent. */
	readonly edges: readonly SeamEdge[];
}

/** Collects and joins straight seam edges using their ordered district pair. */
export function readSpaceBorders(mesh: GridMesh): SpaceBorders {
	const { roles } = classifyEdges(mesh);
	const sides = [...meshSides(mesh)];
	const points = meshPoints(mesh);
	const chains = new Map<string, GridSide[]>();
	for (const side of sides) {
		if (roles[side.side] !== EDGE_CLASS_SEAM) continue;
		const [low, high] = owners(mesh, sides, side);
		if (low > high) continue;
		const key = `${low}:${high}`;
		const edges = chains.get(key) ?? [];
		edges.push(side);
		chains.set(key, edges);
	}
	const seamKeys = new Map<number, string>();
	const seams = Array.from(chains.values()).flatMap((edges) =>
		joinEdges(mesh, points, sides, edges, seamKeys)
	);
	return { mesh, points, roles, sides, seams, seamKeys };
}

/** Internal Grid sides are also interfaces if a district needs convex pieces. */
export function pieceInterfaces(
	{ mesh, roles, points, sides }: SpaceBorders,
	districts: ReadonlySet<number>
): SeamSegment[] {
	const seams: SeamSegment[] = [];
	for (const side of sides) {
		if (roles[side.side] !== EDGE_CLASS_INTERIOR || side.twin < side.side) continue;
		const pair = owners(mesh, sides, side);
		if (!districts.has(pair[0])) continue;
		const parts = [mesh.cellKeys[side.cell], mesh.cellKeys[sides[side.twin].cell]] as const;
		seams.push({
			...seamFrame(mesh, points, [side], pair),
			parts
		});
	}
	return seams;
}

/** Projects an XZ point onto the seam tangent, in meters from its origin. */
export function seamDistance({ origin, tangent }: SeamSegment, point: Point): number {
	return dot(subtract(point, origin), tangent);
}

function joinEdges(
	mesh: GridMesh,
	points: readonly Point[],
	sides: readonly GridSide[],
	edges: readonly GridSide[],
	seamKeys: Map<number, string>
): SeamSegment[] {
	const starts = indexEndpoints(edges, 'start');
	const ends = indexEndpoints(edges, 'end');
	const pending = new Set(edges);
	const seams: SeamSegment[] = [];
	for (const edge of edges) {
		if (!pending.delete(edge)) continue;
		const before = extendChain(points, pending, ends, edge, 'start');
		const after = extendChain(points, pending, starts, edge, 'end');
		const chain = [...before.reverse(), edge, ...after];
		const segment = seamFrame(mesh, points, chain, owners(mesh, sides, edge));
		markSides(chain, segment.key, seamKeys);
		seams.push(segment);
	}
	return seams;
}

function indexEndpoints(edges: readonly GridSide[], endpoint: 'start' | 'end') {
	const index = new Map<number, GridSide[]>();
	for (const edge of edges) {
		const incident = index.get(edge[endpoint]) ?? [];
		incident.push(edge);
		index.set(edge[endpoint], incident);
	}
	return index;
}

function extendChain(
	points: readonly Point[],
	pending: Set<GridSide>,
	index: ReadonlyMap<number, readonly GridSide[]>,
	first: GridSide,
	endpoint: 'start' | 'end'
): GridSide[] {
	const origin = points[first.start];
	const normal = edgeNormal(origin, points[first.end]);
	const chain: GridSide[] = [];
	let end = first[endpoint];
	while (true) {
		const next = index.get(end)?.find((edge) => {
			const vector = subtract(points[edge[endpoint]], origin);
			return (
				pending.has(edge) &&
				Math.abs(dot(vector, normal)) <= planeTolerance &&
				dot(normal, edgeNormal(points[edge.start], points[edge.end])) > 0
			);
		});
		if (!next) return chain;
		pending.delete(next);
		chain.push(next);
		end = next[endpoint];
	}
}

function markSides(edges: readonly GridSide[], key: string, seamKeys: Map<number, string>): void {
	for (const { side, twin } of edges) {
		seamKeys.set(side, key);
		seamKeys.set(twin, key);
	}
}

function seamFrame(
	mesh: GridMesh,
	points: readonly Point[],
	chain: readonly GridSide[],
	districts: readonly [number, number]
): SeamSegment {
	const first = chain[0].start;
	const last = chain[chain.length - 1].end;
	const origin = points[first];
	const end = points[last];
	const length = distance(origin, end);
	const normal = edgeNormal(origin, end);
	return {
		key: `${mesh.vertexKeys[first]}|${mesh.vertexKeys[last]}`,
		districts,
		origin,
		tangent: [-normal[1], normal[0]],
		normal,
		length,
		edges: chain.map(({ side, twin, start, end }) => ({
			index: Math.min(side, twin),
			edge: [points[start], points[end]],
			sides: [side, twin]
		}))
	};
}

function owners(mesh: GridMesh, sides: readonly GridSide[], side: GridSide): [number, number] {
	return [mesh.district[side.cell], mesh.district[sides[side.twin].cell]];
}

/** Unit outward XZ normal for a counterclockwise Grid side. */
export function edgeNormal(origin: Point, end: Point): Point {
	const [x, z] = subtract(end, origin);
	const length = Math.hypot(x, z);
	return [z / length, -x / length];
}
