/** Intersects and partitions convex seam outlines in the segment's local (s, y) frame. */

import {
	area,
	type Edge,
	edges,
	mix,
	type Point,
	type Ring,
	turn
} from '../grid/planar-geometry.ts';

const minimumArea = 1e-12;
const areaRoundoff = 64 * Number.EPSILON;

/** A convex clip and its disjoint outside polygons, in the subject winding. */
export interface OutlineSplit {
	readonly inside: Ring;
	readonly outside: readonly Ring[];
}

/** Intersects two convex rings, preserving the subject's winding. */
export function clipConvexPolygon(subject: Ring, clip: Ring): Ring {
	if (!hasArea(subject) || !hasArea(clip)) return [];
	return edges(counterclockwise(clip)).reduce<Ring>(
		(outline, edge) => clipHalfPlane(outline, edge),
		subject
	);
}

/** Clips to a rectangle or portal and retains each complementary convex strip. */
export function splitOutline(subject: Ring, clip: Ring): OutlineSplit {
	const outside: Ring[] = [];
	let inside = subject;
	for (const [start, end] of edges(counterclockwise(clip))) {
		if (!inside.length) break;
		const piece = clipHalfPlane(inside, [end, start]);
		if (piece.length) outside.push(piece);
		inside = clipHalfPlane(inside, [start, end]);
	}
	return { inside, outside };
}

/** Returns whether a projected face has area beyond numeric roundoff. */
export function hasArea(ring: Ring): boolean {
	return Math.abs(area(ring)) > minimumArea;
}

/** Preserves every convex remainder of a face after the shared portals are cut out. */
export function uncoveredOutline(subject: Ring, portals: readonly Ring[]): readonly Ring[] {
	const total = Math.abs(area(subject));
	const covered = portals.reduce((sum, ring) => sum + Math.abs(area(ring)), 0);
	if (total - covered <= Math.max(minimumArea, areaRoundoff * total)) return [];
	return portals.reduce<readonly Ring[]>(
		(remainders, portal) => remainders.flatMap((part) => splitOutline(part, portal).outside),
		[subject]
	);
}

function counterclockwise(ring: Ring): Ring {
	return area(ring) < 0 ? [...ring].reverse() : ring;
}

function clipHalfPlane(polygon: Ring, [start, end]: Edge): Ring {
	const result: Point[] = [];
	const tolerance = areaRoundoff * Math.hypot(end[0] - start[0], end[1] - start[1]);
	const signed = (point: Point) => {
		const value = turn(start, end, point);
		return Math.abs(value) <= tolerance ? 0 : value;
	};
	const distances = polygon.map(signed);
	polygon.forEach((point, i) => {
		const next = (i + 1) % polygon.length;
		const first = distances[i];
		const second = distances[next];
		if (first >= 0) result.push(point);
		const crosses = first < 0 ? second > 0 : first > 0 && second < 0;
		if (crosses) result.push(mix(point, polygon[next], first / (first - second)));
	});
	return hasArea(result) ? result : [];
}
