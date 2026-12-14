/** Extracts simplified boundary loops from Grid districts and decomposes each region into pieces. */

import type { GridMesh } from '../grid/grid-mesh.ts';
import { meshSides } from '../grid/mesh-boundary.ts';
import { area, distance, dot, type Point, subtract, turn } from '../grid/planar-geometry.ts';
import { decomposeOutersWithHoles, strictlyConvex } from './convex-decomposition.ts';
import { minimumVolume, planeTolerance } from './polyhedron.ts';
import type { PowerZone } from './power-sites.ts';

/** One strictly-convex 2D piece with its active vertical band and districts. */
export interface RegionPolygon {
	readonly id: number;
	readonly vertices: readonly number[];
	readonly low: number;
	readonly high: number;
	readonly districts: ReadonlySet<number>;
}

interface BoundaryEdge {
	readonly start: number;
	readonly end: number;
	readonly other: number;
}

const fullTurn = 2 * Math.PI;
const collinearTolerance = 1e-6;

/** Groups zones by equal vertical bounds and decomposes each group into convex rings. */
export function buildRegionPolygons(
	mesh: GridMesh,
	zones: readonly PowerZone[],
	points: readonly Point[]
): RegionPolygon[] {
	const regions = groupRegions(zones);
	const regionOfDistrict = new Map<number, number>();
	regions.forEach((region, id) => {
		region.districts.forEach((district) => {
			regionOfDistrict.set(district, id);
		});
	});
	let nextId = 0;
	return regions.flatMap(({ low, high, districts }) =>
		decomposeDistrictRegion(mesh, districts, regionOfDistrict, points).map((vertices) => ({
			id: nextId++,
			vertices,
			low,
			high,
			districts
		}))
	);
}

function groupRegions(zones: readonly PowerZone[]) {
	const groups: { low: number; high: number; districts: Set<number> }[] = [];
	for (const zone of zones) {
		const [, low, , , high] = zone.bounds;
		const match = groups.find(
			(group) =>
				Math.abs(group.low - low) <= planeTolerance && Math.abs(group.high - high) <= planeTolerance
		);
		if (match) match.districts.add(zone.district);
		else groups.push({ low, high, districts: new Set([zone.district]) });
	}
	return groups;
}

function decomposeDistrictRegion(
	mesh: GridMesh,
	districts: ReadonlySet<number>,
	regionOfDistrict: ReadonlyMap<number, number>,
	points: readonly Point[]
): number[][] {
	const loops = extractLoops(mesh, districts, regionOfDistrict, points);
	const measured = loops.map((loop) => {
		const vertices = loop.map(({ start }) => start);
		return { vertices, signedArea: area(vertices.map((index) => points[index])) };
	});
	const outers = measured.filter(({ signedArea }) => signedArea > minimumVolume);
	const holes = measured.filter(({ signedArea }) => signedArea < -minimumVolume);
	if (outers.length === 1 && holes.length === 0 && strictlyConvex(outers[0].vertices, points))
		return [outers[0].vertices];
	return decomposeOutersWithHoles(outers, holes, points);
}

function extractLoops(
	mesh: GridMesh,
	districts: ReadonlySet<number>,
	regionOfDistrict: ReadonlyMap<number, number>,
	points: readonly Point[]
): BoundaryEdge[][] {
	const sides = [...meshSides(mesh)];
	const outgoing = new Map<number, BoundaryEdge[]>();
	for (const { twin, cell, start, end } of sides) {
		if (!districts.has(mesh.district[cell])) continue;
		const otherDistrict = twin < 0 ? -1 : mesh.district[sides[twin].cell];
		if (districts.has(otherDistrict)) continue;
		const other = otherDistrict < 0 ? -1 : (regionOfDistrict.get(otherDistrict) ?? -1);
		const list = outgoing.get(start) ?? [];
		list.push({ start, end, other });
		outgoing.set(start, list);
	}
	return traceLoops(outgoing, points).map((loop) => simplifyLoop(loop, points));
}

function traceLoops(
	outgoing: Map<number, BoundaryEdge[]>,
	points: readonly Point[]
): BoundaryEdge[][] {
	const loops: BoundaryEdge[][] = [];
	for (const edges of outgoing.values()) drainVertexLoops(edges, outgoing, points, loops);
	return loops;
}

function drainVertexLoops(
	edges: BoundaryEdge[],
	outgoing: Map<number, BoundaryEdge[]>,
	points: readonly Point[],
	loops: BoundaryEdge[][]
): void {
	while (edges.length > 0) {
		const first = edges.pop() as BoundaryEdge;
		loops.push(walkLoop(first, outgoing, points));
	}
}

function walkLoop(
	first: BoundaryEdge,
	outgoing: Map<number, BoundaryEdge[]>,
	points: readonly Point[]
): BoundaryEdge[] {
	const loop = [first];
	let current = first;
	while (current.end !== first.start) {
		const candidates = outgoing.get(current.end);
		if (!candidates?.length) break;
		const index = pickContinuation(current, candidates, points);
		[current] = candidates.splice(index, 1);
		loop.push(current);
	}
	return loop;
}

function pickContinuation(
	incoming: BoundaryEdge,
	candidates: readonly BoundaryEdge[],
	points: readonly Point[]
): number {
	if (candidates.length === 1) return 0;
	const pivot = points[incoming.end];
	const back = subtract(points[incoming.start], pivot);
	const base = Math.atan2(back[1], back[0]);
	let best = 0;
	let smallest = Infinity;
	candidates.forEach((edge, index) => {
		const forward = subtract(points[edge.end], pivot);
		const sweep = (base - Math.atan2(forward[1], forward[0]) + fullTurn) % fullTurn;
		const angle = sweep === 0 ? fullTurn : sweep;
		if (angle < smallest) {
			smallest = angle;
			best = index;
		}
	});
	return best;
}

function simplifyLoop(loop: readonly BoundaryEdge[], points: readonly Point[]): BoundaryEdge[] {
	const kept = loop.filter((edge, i) => {
		const prev = loop[(i + loop.length - 1) % loop.length];
		return (
			prev.other !== edge.other ||
			!collinearForward(points[prev.start], points[edge.start], points[edge.end])
		);
	});
	return kept.map((edge, i) => ({
		start: edge.start,
		end: kept[(i + 1) % kept.length].start,
		other: edge.other
	}));
}

function collinearForward(start: Point, middle: Point, end: Point): boolean {
	return (
		Math.abs(turn(start, middle, end)) <= collinearTolerance * distance(start, end) &&
		dot(subtract(middle, start), subtract(end, middle)) > 0
	);
}
