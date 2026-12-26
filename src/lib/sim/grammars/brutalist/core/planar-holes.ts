/** Clips chart polygons and extracts closed apertures from the complement of solid ribbons. */

import { ShapeUtils } from 'three/src/extras/ShapeUtils.js';
import { Vector2 } from 'three/src/math/Vector2.js';

interface Region {
	readonly points: readonly Vector2[];
	readonly box: readonly [left: number, right: number, bottom: number, top: number];
}
interface Edge {
	readonly start: Vector2;
	readonly vector: Vector2;
	readonly region: number;
	readonly box: Region['box'];
	readonly cuts: number[];
}
type Link = { readonly point: Vector2; readonly next: string };
const SNAP = 1e7;
const MIN_EDGE = 0.00015;

/** Subtracts closed ribbons from a clear section, keeping castable openings. */
export function planarHoles(perimeter: Vector2[], ribbons: readonly Vector2[][]): Vector2[][] {
	if (perimeter.length < 3) return [];
	const host = region(perimeter, true);
	const regions = [
		host,
		...ribbons.map((ring) => region(ring, false)).filter((item) => overlaps(host, item))
	];
	const edges = regions.flatMap((item, index) => segments(item, index));
	edges.sort((a, b) => a.box[0] - b.box[0]);
	for (let i = 0; i < edges.length; i++) intersections(edges, i);
	const boundary = new Map<string, Link>();
	for (const edge of edges) addFragments(boundary, edge, regions);
	return collectHoles(boundary);
}

/** Clips a chart polygon at one horizontal or vertical station. */
export function clipAxis(
	ring: readonly Vector2[],
	axis: 'x' | 'y',
	station: number,
	direction: number
): Vector2[] {
	const result: Vector2[] = [];
	let before = ring[ring.length - 1];
	if (!before) return result;
	for (const point of ring) {
		const from = (before[axis] - station) * direction;
		const to = (point[axis] - station) * direction;
		if (from * to < 0) {
			const cut = before.clone().lerp(point, from / (from - to));
			cut[axis] = station;
			result.push(cut);
		}
		if (to >= 0) result.push(point);
		before = point;
	}
	return result;
}

/** Removes needless stations and drops a counterclockwise hole that is too small or thin to cast. */
export function castableHole(loop: Vector2[]): Vector2[] | undefined {
	const clean = removeShortEdges(loop);
	return castable(clean) ? clean : undefined;
}

function region(points: Vector2[], outer: boolean): Region {
	const ordered = ShapeUtils.area(points) > 0 === outer ? points : points.slice().reverse();
	return { points: ordered, box: extent(points) };
}

function extent(points: readonly Vector2[]): Region['box'] {
	let left = Infinity;
	let right = -Infinity;
	let bottom = Infinity;
	let top = -Infinity;
	for (const { x, y } of points) {
		left = Math.min(left, x);
		right = Math.max(right, x);
		bottom = Math.min(bottom, y);
		top = Math.max(top, y);
	}
	return [left, right, bottom, top];
}

function overlaps(a: Pick<Region, 'box'>, b: Pick<Region, 'box'>): boolean {
	const [left, right, bottom, top] = a.box;
	return left <= b.box[1] && right >= b.box[0] && bottom <= b.box[3] && top >= b.box[2];
}

function segments({ points }: Region, index: number): Edge[] {
	return points.map((start, i) => {
		const end = points[(i + 1) % points.length];
		const vector = end.clone().sub(start);
		return { start, vector, region: index, box: extent([start, end]), cuts: [0, 1] };
	});
}
function intersections(edges: readonly Edge[], i: number): void {
	const first = edges[i];
	for (let j = i + 1; j < edges.length; j++) {
		const next = edges[j];
		if (next.box[0] > first.box[1]) break;
		if (next.region !== first.region && overlaps(first, next)) intersect(first, next);
	}
}

function intersect(first: Edge, next: Edge): void {
	const determinant = first.vector.cross(next.vector);
	if (Math.abs(determinant) < 1e-12) return;
	const x = next.start.x - first.start.x;
	const y = next.start.y - first.start.y;
	const along = (x * next.vector.y - y * next.vector.x) / determinant;
	const across = (x * first.vector.y - y * first.vector.x) / determinant;
	if (along < 0 || along > 1 || across < 0 || across > 1) return;
	first.cuts.push(along);
	next.cuts.push(across);
}

function addFragments(boundary: Map<string, Link>, edge: Edge, regions: readonly Region[]): void {
	const { start, vector, cuts, region } = edge;
	cuts.sort((a, b) => a - b);
	const middle = new Vector2();
	for (let i = 1; i < cuts.length; i++) {
		const from = cuts[i - 1];
		const to = cuts[i];
		if (to - from < 1e-8) continue;
		middle.copy(start).addScaledVector(vector, (from + to) / 2);
		if (region && !contains(regions[0], middle)) continue;
		if (regions.some((item, j) => j > 0 && j !== region && contains(item, middle))) continue;
		const point = snap(start, vector, from);
		const key = stationKey(point);
		const next = stationKey(snap(start, vector, to));
		if (key !== next) boundary.set(key, { point, next });
	}
}
function contains({ box, points }: Region, { x, y }: Vector2): boolean {
	if (x <= box[0] || x >= box[1] || y <= box[2] || y >= box[3]) return false;
	let inside = false;
	let before = points[points.length - 1];
	for (const point of points) {
		if (
			before.y > y !== point.y > y &&
			x < before.x + ((point.x - before.x) * (y - before.y)) / (point.y - before.y)
		)
			inside = !inside;
		before = point;
	}
	return inside;
}

function snap(start: Vector2, vector: Vector2, t: number): Vector2 {
	return new Vector2(
		Math.round((start.x + vector.x * t) * SNAP),
		Math.round((start.y + vector.y * t) * SNAP)
	);
}

function stationKey({ x, y }: Vector2): string {
	return `${x},${y}`;
}

function collectHoles(boundary: Map<string, Link>): Vector2[][] {
	const holes: Vector2[][] = [];
	for (const start of boundary.keys()) {
		const clean = castableHole(traceLoop(boundary, start));
		if (clean) holes.push(clean);
	}
	return holes;
}
function traceLoop(boundary: Map<string, Link>, start: string): Vector2[] {
	const loop: Vector2[] = [];
	let key = start;
	do {
		const link = boundary.get(key);
		if (!link) return [];
		boundary.delete(key);
		loop.push(link.point.divideScalar(SNAP));
		key = link.next;
	} while (key !== start);
	return loop;
}

function removeShortEdges(loop: Vector2[]): Vector2[] {
	const kept: Vector2[] = [];
	for (const point of loop) {
		if (!kept.length || point.distanceToSquared(kept[kept.length - 1]) >= MIN_EDGE ** 2)
			kept.push(point);
	}
	const last = kept[kept.length - 1];
	if (last && last.distanceToSquared(kept[0]) < MIN_EDGE ** 2) kept.pop();
	return kept.filter((point, i) => {
		const before = kept[(i + kept.length - 1) % kept.length];
		const after = kept[(i + 1) % kept.length];
		const area =
			(point.x - before.x) * (after.y - before.y) - (point.y - before.y) * (after.x - before.x);
		return Math.abs(area) > 0.00002 * before.distanceTo(after);
	});
}

function castable(loop: Vector2[]): boolean {
	if (loop.length < 3) return false;
	const perimeter = loop.reduce(
		(sum, point, i) => sum + point.distanceTo(loop[(i + 1) % loop.length]),
		0
	);
	return ShapeUtils.area(loop) > Math.max(0.01, perimeter * 0.019);
}
