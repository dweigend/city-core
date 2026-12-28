/** Subtracts the mouths of voids from the contour of a planar face. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import type { SurfacePoint } from './brutalist-frame.ts';

/** Points closer than this, in meters, are one station. */
const WELD = 1e-6;

/** Face that remains around its mouths. */
interface CarvedContour {
	readonly outer: SurfacePoint[];
	/** Mouths that do not touch the contour. */
	readonly holes: SurfacePoint[][];
}

/**
 * Removes counterclockwise, mutually disjoint mouths that lie inside a counterclockwise contour or
 * share a part of its boundary. Their corners stay stations of the contour, so that the neighboring
 * face meets it exactly. A mouth as wide as the contour leaves one part below and one above it.
 */
export function carveContour(
	contour: readonly SurfacePoint[],
	mouths: readonly (readonly SurfacePoint[])[],
	normal: Vector3
): CarvedContour[] {
	const corners = mouths.flat();
	const stations = contour.flatMap((from, i) => [
		from,
		...between(from, contour[(i + 1) % contour.length], corners)
	]);
	const points: SurfacePoint[] = [];
	const idOf = (station: SurfacePoint): number => {
		const known = points.findIndex(({ point }) => point.distanceTo(station.point) < WELD);
		return known < 0 ? points.push(station) - 1 : known;
	};
	const next = new Map(edgesOf(stations.map(idOf)));
	const edges = mouths.flatMap((mouth) => edgesOf(mouth.map(idOf)));
	// Edges shared with the contour open it before any other one may bound the remaining face.
	const inner = edges.filter(([from, to]) => next.get(from) !== to);
	for (const [from, to] of edges) if (next.get(from) === to) next.delete(from);
	for (const [from, to] of inner) next.set(to, from);
	const loops = traceLoops(next).map((loop) => loop.map((id) => points[id]));
	const parts = loops.filter((loop) => turning(loop, normal) > 0);
	if (parts.length === 0) throw new RangeError('Brutalist void removes a whole face');
	const holes = loops.filter((loop) => !parts.includes(loop));
	return parts.map((outer, i) => ({ outer, holes: i === 0 ? holes : [] }));
}

/** Stations strictly inside an edge, in its direction. */
function between(
	from: SurfacePoint,
	to: SurfacePoint,
	stations: readonly SurfacePoint[]
): SurfacePoint[] {
	const edge = to.point.clone().sub(from.point);
	const length = edge.length();
	edge.divideScalar(length);
	const along = ({ point }: SurfacePoint) => point.clone().sub(from.point).dot(edge);
	return stations
		.filter((station) => {
			const at = along(station);
			const foot = from.point.clone().addScaledVector(edge, at);
			return at > WELD && at < length - WELD && foot.distanceTo(station.point) < WELD;
		})
		.sort((a, b) => along(a) - along(b));
}

function edgesOf(ring: readonly number[]): [from: number, to: number][] {
	return ring.map((from, i) => [from, ring[(i + 1) % ring.length]]);
}

function traceLoops(next: Map<number, number>): number[][] {
	const loops: number[][] = [];
	for (const start of next.keys()) {
		const loop = takeLoop(next, start);
		if (loop.length > 2) loops.push(loop);
	}
	return loops;
}

/** Removes every edge that it follows, so that even a broken outline ends. */
function takeLoop(next: Map<number, number>, start: number): number[] {
	const loop: number[] = [];
	let at = start;
	do {
		const to = next.get(at);
		if (to === undefined) throw new RangeError('Brutalist void outline does not close');
		next.delete(at);
		loop.push(at);
		at = to;
	} while (at !== start);
	return loop;
}

/** Twice the signed area of a loop seen against the normal. */
function turning(loop: readonly SurfacePoint[], normal: Vector3): number {
	const [{ point: origin }] = loop;
	return loop.reduce((sum, { point }, i) => {
		const after = loop[(i + 1) % loop.length].point.clone().sub(origin);
		return sum + point.clone().sub(origin).cross(after).dot(normal);
	}, 0);
}
