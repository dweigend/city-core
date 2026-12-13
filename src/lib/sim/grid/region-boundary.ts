/** Splits intersecting boundaries and traces oriented loops with their holes. */

import {
	area,
	type Bounds,
	bounds,
	contains,
	dot,
	type Edge,
	edgeKey,
	edges,
	intersection,
	midpoint,
	onEdge,
	overlaps,
	type Point,
	parameter,
	type Ring,
	type Shape,
	subtract
} from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';

interface Part {
	readonly edge: Edge;
	readonly sources: Edge[];
}

interface Segment {
	readonly source: Edge;
	readonly edge: Edge;
	readonly box: Bounds;
	readonly stops: Set<Point>;
}

/** One complete rotation in radians. */
const FULL_TURN = 2 * Math.PI;

/** Splits crossings and collinear overlaps, emitting each undirected segment once. */
export function partition(source: readonly Edge[], pool: PointPool): Part[] {
	const segments: Segment[] = [];
	for (const side of source) {
		const [start, end] = side;
		const edge: Edge = [pool.weld(start), pool.weld(end)];
		if (edge[0] !== edge[1])
			segments.push({ source: side, edge, box: bounds(edge), stops: new Set(edge) });
	}
	const parts = new Map<string, Part>();
	const sorted = [...segments].sort((first, second) => first.box.min[0] - second.box.min[0]);
	for (const i of sorted.keys()) splitNeighbors(sorted, i, pool);
	for (const segment of segments) appendSegments(segment, parts);
	return [...parts.values()];
}

/** Reports which sides of a partitioned edge are inside, even on coincident boundaries. */
export function membership(
	shape: Shape,
	source: readonly Edge[],
	edge: Edge,
	epsilon: number,
	sources?: readonly Edge[]
): readonly [left: boolean, right: boolean] {
	const middle = midpoint(...edge);
	const boundary = sources
		? sources.find((side) => source.includes(side))
		: source.find((side) => edge.every((point) => onEdge(point, side, epsilon)));
	if (boundary) {
		const aligned = dot(subtract(edge[1], edge[0]), subtract(boundary[1], boundary[0])) > 0;
		return [aligned, !aligned];
	}
	let inside = false;
	for (const ring of shape) if (contains(ring, middle)) inside = !inside;
	return [inside, inside];
}

/** Follows directed edges with the interior to the left. Holes have negative area. */
export function trace(source: Iterable<Edge>): Point[][] {
	const remaining = new Set(source);
	const outgoing = new Map<Point, Edge[]>();
	for (const edge of remaining) {
		const choices = outgoing.get(edge[0]) ?? [];
		choices.push(edge);
		outgoing.set(edge[0], choices);
	}
	const rings: Point[][] = [];
	for (const first of remaining) rings.push(traceRing(first, remaining, outgoing));
	return rings;
}

/** Attaches holes to the smallest enclosing loop using edge interiors to avoid pinch vertices. */
export function groupComponents(shape: Shape): Shape[] {
	const shells = shape
		.filter((ring) => area(ring) > 0)
		.sort((first, second) => area(first) - area(second));
	const groups: Ring[][] = shells.map((shell) => [shell]);
	for (const hole of shape) {
		if (area(hole) >= 0) continue;
		const samples = edges(hole).map((edge) => midpoint(...edge));
		const owner = shells.findIndex((shell) => samples.some((point) => contains(shell, point)));
		if (owner < 0) throw new RangeError('Grid region hole must lie inside an outer loop');
		groups[owner].push(hole);
	}
	return groups;
}

function appendSegments(segment: Segment, parts: Map<string, Part>): void {
	const along = (point: Point) => parameter(point, segment.edge);
	const stops = [...segment.stops].sort((first, second) => along(first) - along(second));
	for (let j = 1; j < stops.length; j++) {
		const edge: Edge = [stops[j - 1], stops[j]];
		const part = parts.get(edgeKey(edge)) ?? parts.get(edgeKey([edge[1], edge[0]]));
		if (part) part.sources.push(segment.source);
		else parts.set(edgeKey(edge), { edge, sources: [segment.source] });
	}
}

function traceRing(
	first: Edge,
	remaining: Set<Edge>,
	outgoing: ReadonlyMap<Point, Edge[]>
): Point[] {
	const ring: Point[] = [];
	let current = first;
	do {
		const choices = outgoing.get(current[1]);
		if (!choices || !remaining.delete(current)) throw new RangeError('Grid boundary must close');
		ring.push(current[0]);
		current = followBoundary(current, choices);
	} while (current !== first);
	return ring;
}

function splitAtContact(first: Segment, second: Segment, pool: PointPool): void {
	if (!overlaps(first.box, second.box, pool.epsilon)) return;
	const firstStops = second.edge.filter((point) => onEdge(point, first.edge, pool.epsilon));
	const secondStops = first.edge.filter((point) => onEdge(point, second.edge, pool.epsilon));
	for (const point of firstStops) first.stops.add(point);
	for (const point of secondStops) second.stops.add(point);
	if (firstStops.length || secondStops.length) return;
	const crossing = intersection(first.edge, second.edge, pool.epsilon);
	if (!crossing) return;
	const shared = pool.weld(crossing);
	first.stops.add(shared);
	second.stops.add(shared);
}

function followBoundary([start, end]: Edge, choices: Edge[]): Edge {
	const angle = (point: Point) => Math.atan2(point[1] - end[1], point[0] - end[0]);
	const incoming = angle(start);
	const sweep = (edge: Edge) => (incoming - angle(edge[1]) + FULL_TURN) % FULL_TURN;
	return choices.reduce((best, edge) => (sweep(edge) < sweep(best) ? edge : best));
}

/** Only later segments whose X interval overlaps can introduce new contacts. */
function splitNeighbors(sorted: readonly Segment[], i: number, pool: PointPool): void {
	const segment = sorted[i];
	const limit = segment.box.max[0] + pool.epsilon;
	for (let j = i + 1; j < sorted.length && sorted[j].box.min[0] <= limit; j++) {
		splitAtContact(segment, sorted[j], pool);
	}
}
