/** Joins the outside edges of a Continua tile to its wall chart. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import { radialNormal, type SurfacePoint, type WallFrame } from '../core/brutalist-frame.ts';
import { WALL } from '../core/brutalist-patch.ts';
import type { BrutalistWriter } from '../core/brutalist-writer.ts';
import type { saddleTile } from './continua-field.ts';

/** Closes the exposed edges with normals that meet the field continuously. */
export function closeTile(
	opaque: BrutalistWriter,
	frame: WallFrame,
	outer: SurfacePoint[],
	edges: ReturnType<typeof saddleTile>['edges'],
	border: boolean[]
): void {
	edges.forEach((edge, j) => {
		if (!border[j]) return;
		// A straight horizontal collar uses the section normal, with no vertical field slope.
		const contour =
			frame.circle || j % 2
				? edge
				: edge.map(({ normal, ...sample }) => ({
						...sample,
						normal: normal.clone().setY(0).normalize()
					}));
		curtainCollar(opaque, frame, [outer[j], outer[(j + 1) % 4]], contour);
	});
}
/** Joins an outer curtain edge to the sampled field, carrying its analytic normals. */
function curtainCollar(
	writer: BrutalistWriter,
	frame: WallFrame,
	ends: readonly [SurfacePoint, SurfacePoint],
	edge: readonly (SurfacePoint & { readonly normal: Vector3 })[]
): void {
	const mid = 2 + Math.floor(edge.length / 2);
	const faces = [[0, 1, mid]];
	for (let i = 3; i < edge.length + 2; i++) faces.push([Number(i > mid), i, i - 1]);
	const normals = [
		...ends.map(({ u }) => radialNormal(frame, u)),
		...edge.map(({ normal }) => normal)
	];
	writer.face([...ends, ...edge], faces, frame.normal, WALL, normals);
}
