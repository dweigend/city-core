/** Triangulates planar wall and roof charts while retaining opening and course seam stations. */

import { ShapeUtils } from 'three/src/extras/ShapeUtils.js';
import { Vector2 } from 'three/src/math/Vector2.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import { MaterialRole } from '../facade/facade-types.ts';
import { radialNormal, type WallFrame, wallPoint } from './brutalist-frame.ts';
import type {
	BrutalistStreams,
	BrutalistWriter,
	SurfacePoint,
	SurfaceStyle
} from './brutalist-writer.ts';

const STATION_EPSILON = 1e-8;

/** Material shared by a cast concrete body and its reveals. */
export const WALL = { role: MaterialRole.wall } as const;
/** Concrete chamfer or cast coping. */
export const ARRIS = { role: MaterialRole.trim } as const;
/** Mineral ground course. */
export const PLINTH = { role: MaterialRole.plinth } as const;
/** Roof deck covering. */
export const ROOF = { role: MaterialRole.roof } as const;
/** Upward normal for horizontal caps. */
export const UP = new Vector3(0, 1, 0);
/** Downward normal for the underside. */
export const DOWN = new Vector3(0, -1, 0);

/** Triangulates an oriented plane with through-holes, preserving its boundary segmentation. */
export function patch(
	writer: BrutalistWriter,
	outer: readonly SurfacePoint[],
	holes: readonly (readonly SurfacePoint[])[],
	normal: Vector3,
	style: SurfaceStyle,
	weldTolerance = 0
): void {
	const origin = outer[0].point;
	const tangent =
		Math.abs(normal.y) > 0.99
			? new Vector3(1, 0, 0)
			: outer[1].point.clone().sub(origin).normalize();
	const vertical = normal.clone().cross(tangent);
	const project = ({ point }: SurfacePoint) => new Vector2(point.dot(tangent), point.dot(vertical));
	const rim = outer.map(project);
	const cuts = holes.map((hole) => hole.map(project));
	const points = [...rim, ...cuts.flat()];
	const vertices = [...outer, ...holes.flat()];
	const nearby = projectedStations(points);
	const triangles = ShapeUtils.triangulateShape(rim, cuts).flatMap((face) =>
		stitch(face, points, vertices, nearby, weldTolerance)
	);
	writer.face(vertices, triangles, normal, style);
}

function stitch(
	face: readonly number[],
	points: readonly Vector2[],
	vertices: SurfacePoint[],
	nearby: Nearby,
	weldTolerance: number
): number[][] {
	const [a, b, c] = face;
	const ab = points[b].clone().sub(points[a]);
	const ac = points[c].clone().sub(points[a]);
	const area = ab.cross(ac);
	const span = Math.max(ab.length(), ac.length(), points[b].distanceTo(points[c]));
	if (Math.abs(area) < Math.max(STATION_EPSILON, weldTolerance * span)) return [];
	const oriented = area > 0 ? [a, b, c] : [a, c, b];
	const path = oriented.flatMap((id, i) =>
		stations(points, id, oriented[(i + 1) % 3], nearby, weldTolerance)
	);
	if (path.length === 3) return [oriented];
	// Earcut can skip collinear stations when bridging aligned holes. Split both sides at the same points.
	const first = vertices[a];
	const second = vertices[b];
	const third = vertices[c];
	const center =
		vertices.push({
			point: first.point.clone().add(second.point).add(third.point).divideScalar(3),
			u: (first.u + second.u + third.u) / 3,
			ao: ((first.ao ?? 0) + (second.ao ?? 0) + (third.ao ?? 0)) / 3
		}) - 1;
	return path.map((index, i) => [index, path[(i + 1) % path.length], center]);
}

function stations(
	points: readonly Vector2[],
	start: number,
	end: number,
	nearby: Nearby,
	weldTolerance: number
): number[] {
	const origin = points[start];
	const dx = points[end].x - origin.x;
	const dy = points[end].y - origin.y;
	const square = dx * dx + dy * dy;
	const tolerance = Math.max(STATION_EPSILON, weldTolerance * Math.sqrt(square));
	const between: { index: number; t: number }[] = [];
	for (const index of nearby(origin, points[end], weldTolerance)) {
		const x = points[index].x - origin.x;
		const y = points[index].y - origin.y;
		if (Math.abs(x * dy - y * dx) > tolerance) continue;
		const t = (x * dx + y * dy) / square;
		if (t > STATION_EPSILON && t < 1 - STATION_EPSILON) between.push({ index, t });
	}
	return [start, ...between.sort((a, b) => a.t - b.t).map(({ index }) => index)];
}

type Nearby = (start: Vector2, end: Vector2, tolerance: number) => readonly number[];
function projectedStations(points: readonly Vector2[]): Nearby {
	const byAxis = (axis: 'x' | 'y') =>
		points.map((_, i) => i).sort((a, b) => points[a][axis] - points[b][axis]);
	const indices = { x: byAxis('x'), y: byAxis('y') };
	return (start, end, tolerance) => {
		const axis = Math.abs(start.x - end.x) > Math.abs(start.y - end.y) ? 'x' : 'y';
		const ordered = indices[axis];
		const low = Math.min(start[axis], end[axis]) - tolerance - STATION_EPSILON;
		const high = Math.max(start[axis], end[axis]) + tolerance + STATION_EPSILON;
		const lower = firstAtLeast(ordered, points, axis, low);
		return ordered.slice(lower, firstAtLeast(ordered, points, axis, high));
	};
}

function firstAtLeast(
	ids: readonly number[],
	points: readonly Vector2[],
	axis: 'x' | 'y',
	value: number
): number {
	let start = 0;
	let end = ids.length;
	while (start < end) {
		const middle = (start + end) >>> 1;
		if (points[ids[middle]][axis] < value) start = middle + 1;
		else end = middle;
	}
	return start;
}

/** Bridges a straight edge to a denser corresponding curve while preserving every station. */
export function collar(
	writer: BrutalistWriter,
	from: SurfacePoint,
	to: SurfacePoint,
	edge: readonly SurfacePoint[]
): void {
	const mid = Math.floor(edge.length / 2);
	writer.strip([from, to, edge[mid]], WALL);
	for (let i = 1; i < edge.length; i++)
		writer.strip([i <= mid ? from : to, edge[i], edge[i - 1]], WALL);
}

/** Connects two equally sampled bands with a shared first row and opposite winding. */
export function pairedStencil(levels: number, stride: number): number[][] {
	return Array.from({ length: 2 * levels }, (_, row) => {
		const start = row === levels ? 0 : row * stride;
		const end = (row + 1) * stride;
		return Array.from({ length: stride - 1 }, (_, i) => {
			const a = start + i;
			const b = end + i;
			return row < levels
				? [
						[a, a + 1, b + 1],
						[a, b + 1, b]
					]
				: [
						[a, b + 1, a + 1],
						[a, b, b + 1]
					];
		}).flat();
	}).flat();
}

/** Reverses the winding of an indexed patch with mirrored parameterization. */
export function flipped(faces: readonly number[][]): number[][] {
	return faces.map(([a, b, c]) => [a, c, b]);
}

/** Lines a sampled aperture with a curved seat and matching opaque rebate. */
export function curvedSeat(
	streams: BrutalistStreams,
	{ frame, u, y, depth }: { frame: WallFrame; u: number; y: number; depth: number },
	rim: readonly SurfacePoint[],
	style: SurfaceStyle
): void {
	const inset = depth + Math.min(depth * 0.23, 0.18);
	const pane = rim.map(({ u, point }) =>
		wallPoint(frame, u, point.y - frame.origin.y, inset, 0.15)
	);
	pane.push(wallPoint(frame, u, y, inset, 0.15));
	const faces = rim.map((_, i) => [i, (i + 1) % rim.length, rim.length]);
	const normals = frame.circle ? pane.map(({ u }) => radialNormal(frame, u)) : undefined;
	streams.glass.face(pane, faces, frame.normal, style, normals);
	for (let i = 0; i < rim.length; i++) {
		const j = (i + 1) % rim.length;
		streams.opaque.ruled([rim[i], rim[j], pane[j], pane[i]], WALL);
	}
}
