/** Triangulates planar wall and roof charts while retaining opening and course seam stations. */

import { ShapeUtils } from 'three/src/extras/ShapeUtils.js';
import { Vector2 } from 'three/src/math/Vector2.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import { MaterialRole } from '../facade/facade-types.ts';
import type { BrutalistWriter, SurfacePoint, SurfaceStyle } from './brutalist-writer.ts';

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
	style: SurfaceStyle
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
	const triangles = ShapeUtils.triangulateShape(rim, cuts).flatMap((face) =>
		stitch(face, points, vertices)
	);
	writer.face(vertices, triangles, normal, style);
}

function stitch(
	face: readonly number[],
	points: readonly Vector2[],
	vertices: SurfacePoint[]
): number[][] {
	const [a, b, c] = face;
	const ab = points[b].clone().sub(points[a]);
	const ac = points[c].clone().sub(points[a]);
	const area = ab.cross(ac);
	if (Math.abs(area) < STATION_EPSILON) return [];
	const oriented = area > 0 ? [a, b, c] : [a, c, b];
	const path = oriented.flatMap((id, i) => stations(points, id, oriented[(i + 1) % 3]));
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

function stations(points: readonly Vector2[], start: number, end: number): number[] {
	const origin = points[start];
	const dx = points[end].x - origin.x;
	const dy = points[end].y - origin.y;
	const square = dx * dx + dy * dy;
	const between: { index: number; t: number }[] = [];
	for (let index = 0; index < points.length; index++) {
		const x = points[index].x - origin.x;
		const y = points[index].y - origin.y;
		if (Math.abs(x * dy - y * dx) > STATION_EPSILON) continue;
		const t = (x * dx + y * dy) / square;
		if (t > STATION_EPSILON && t < 1 - STATION_EPSILON) between.push({ index, t });
	}
	return [start, ...between.sort((a, b) => a.t - b.t).map(({ index }) => index)];
}
