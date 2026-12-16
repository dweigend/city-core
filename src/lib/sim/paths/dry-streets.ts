/** Clips Grid streets at the waterline and stitches the dry fragments to in-cell quays. */

import { locateCell } from '../grid/cell-lookup.ts';
import { classifyEdges, EDGE_CLASS_SEAM } from '../grid/edge-classes.ts';
import type { GridMesh } from '../grid/grid-mesh.ts';
import { meshPoints, meshSides } from '../grid/mesh-boundary.ts';
import {
	distance,
	type Edge,
	midpoint,
	mix,
	onEdge,
	type Point,
	parameter,
	tolerance
} from '../grid/planar-geometry.ts';
import { groundHeight, submerged, terrainTrace } from '../grid/terrain-trace.ts';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import { sampleGround, waterline } from '../terrain/waterline.ts';
import { normal } from './planar-axis.ts';
import {
	addLink,
	addVertex,
	type Graph,
	type Link,
	type Street,
	type Vertex
} from './street-graph.ts';

interface Interval {
	readonly start: Point;
	readonly end: Point;
	readonly slope: number;
}

/** Weld distance in meters shared by shoreline cuts and bridgeheads. */
export const weld = 1e-6;
const bankDistances = [1, 5, 12, 22, 32];
const recessLimit = 35;

/** Keeps Grid vertex indices even for submerged and disconnected vertices. */
export function dryStreets(mesh: GridMesh, surface: TerrainSurface): Graph {
	const graph: Graph = { nodes: [], edges: [] };
	if (!mesh.cellKeys.length) return graph;
	const vertices = meshPoints(mesh).map((point) => addVertex(graph, point));
	const cuts = vertices.filter(({ point }) => Math.abs(sampleGround(surface, point).gap) < weld);
	const { roles, owner } = classifyEdges(mesh);
	const endpoint = endpoints(graph, cuts);
	for (const { start, end, side, twin, cell } of meshSides(mesh)) {
		if (twin >= 0 && twin < side) continue;
		const other = twin < 0 ? -1 : owner[twin];
		const rank = hierarchy(mesh, roles[side], cell, other);
		const first = vertices[start];
		const last = vertices[end];
		for (const run of dryIntervals(surface, first.point, last.point)) {
			const from = endpoint(run.start, first);
			const to = endpoint(run.end, last);
			const bank = other < 0 && facesWater(surface, run);
			addLink(graph, from, to, bank ? 'quay' : rank, { cell, other, side, twin, slope: run.slope });
		}
	}
	stitchBanks(graph, surface, mesh, cuts);
	graph.edges.forEach((edge) => {
		if (edge.rank === 'quay') closeRecess(edge);
	});
	return graph;
}

function endpoints(graph: Graph, cuts: Vertex[]) {
	return (point: Point, vertex: Vertex) => {
		if (distance(point, vertex.point) < weld) return vertex;
		const node = addVertex(graph, point);
		cuts.push(node);
		return node;
	};
}

/** One pass over triangle stops measures the steepest dry segment and splits at zero clearance. */
function dryIntervals(surface: TerrainSurface, start: Point, end: Point): Interval[] {
	const runs: Interval[] = [];
	let origin = start;
	let previous = start;
	let before = sampleGround(surface, start);
	let slope = 0;
	const finish = (point: Point) => {
		if (before.gap >= 0 && distance(origin, point) > weld)
			runs.push({ start: origin, end: point, slope });
	};
	const stops = terrainTrace(surface, start, end);
	stops.push(end);
	for (const point of stops) {
		const length = distance(previous, point);
		if (length <= tolerance) continue;
		const after = sampleGround(surface, point);
		const grade = Math.abs(after.height - before.height) / length;
		slope = Math.max(slope, grade);
		if (before.gap < 0 !== after.gap < 0) {
			const cut = mix(previous, point, before.gap / (before.gap - after.gap));
			finish(cut);
			origin = cut;
			slope = grade;
		}
		before = after;
		previous = point;
	}
	finish(end);
	return runs;
}

function stitchBanks(graph: Graph, surface: TerrainSurface, mesh: GridMesh, cuts: Vertex[]): void {
	const vertices = new Map<string, Vertex>();
	const vertex = (point: Point) => {
		const key = point.join(',');
		const known = vertices.get(key);
		if (known) return known;
		const node = cuts.find((cut) => distance(cut.point, point) < weld) ?? addVertex(graph, point);
		vertices.set(key, node);
		return node;
	};
	for (const segment of waterline(surface)) {
		if (distance(...segment) < weld) continue;
		const [first, last] = segment;
		const stops = splitBank(segment, cuts);
		let from = vertex(first);
		for (const to of [...stops, vertex(last)]) {
			addQuay(graph, mesh, surface, from, to);
			from = to;
		}
	}
}

function splitBank(segment: Edge, cuts: Vertex[]): Vertex[] {
	const inside = cuts.filter(({ point }) => onEdge(point, segment, weld));
	return inside.sort(
		(first, last) => parameter(first.point, segment) - parameter(last.point, segment)
	);
}

function addQuay(
	graph: Graph,
	mesh: GridMesh,
	surface: TerrainSurface,
	from: Vertex,
	to: Vertex
): void {
	const length = distance(from.point, to.point);
	if (length < weld) return;
	const cell = locateCell(mesh, ...midpoint(from.point, to.point));
	if (cell < 0 || from.links.some((edge) => edge.to === to)) return;
	const rise = groundHeight(surface, ...from.point) - groundHeight(surface, ...to.point);
	addLink(graph, from, to, 'quay', { cell, slope: Math.abs(rise) / length });
}

function hierarchy(mesh: GridMesh, role: number, left: number, right: number): Street['rank'] {
	if (role !== EDGE_CLASS_SEAM) return 'lane';
	const branch = (cell: number) => mesh.districtKeys[mesh.district[cell]].split('/')[1];
	return branch(left) === branch(right) ? 'walk' : 'corridor';
}

function facesWater(surface: TerrainSurface, { start, end }: Interval): boolean {
	if (!surface.wet) return false;
	const [x, z] = midpoint(start, end);
	const [u, v] = normal(end, start);
	return bankDistances.some((step) => submerged(surface, x + step * u, z + step * v));
}

/** Continue the promenade across short inward-facing steps of a clipped bank. */
function closeRecess(start: Link): void {
	const gap: Link[] = [];
	let node = start.to;
	let length = 0;
	while (length < recessLimit) {
		const next = node.links.find((edge) => edge.from === node && edge.other < 0);
		if (!next) return;
		if (next.rank === 'quay') break;
		gap.push(next);
		length += next.length;
		node = next.to;
	}
	if (length < recessLimit) for (const edge of gap) edge.rank = 'quay';
}
