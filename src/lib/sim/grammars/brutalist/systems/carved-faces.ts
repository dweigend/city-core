/** Splits the surface of carved voids into mouths on the hull and shaded faces inside the body. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import type { FoldBounds, SurfacePoint, WallFrame } from '../core/brutalist-frame.ts';
import { UP } from '../core/brutalist-patch.ts';
import { apertureCavity } from '../core/glazing-seat.ts';
import type { CarvedVoid } from './carved-voids.ts';

/** Vertices closer to a wall plane, in meters, belong to a mouth. */
export const ON_PLANE = 1e-6;
/** Distance at which the faces of a void shade each other, as a share of its height. */
const SHADE_SHARE = 0.4;

type FacePlane = Pick<WallFrame, 'origin' | 'normal'>;

/** Face of a void inside the body, wound so that it bounds the concrete. */
export interface CutFace {
	readonly ring: readonly Vector3[];
	/** Occlusion in [0, 1) at a point of the face, growing with its depth behind the mouths. */
	readonly shade: (point: Vector3) => number;
}

/** Plane of the level roof above a wall. */
export function roofPlane({ height }: FoldBounds, { origin }: WallFrame): FacePlane {
	return { origin: origin.clone().addScaledVector(UP, height), normal: UP };
}

/** Faces of all voids that do not open the hull. */
export function voidFaces(
	voids: readonly CarvedVoid[],
	frames: readonly WallFrame[],
	bounds: FoldBounds
): CutFace[] {
	const roof = roofPlane(bounds, frames[0]);
	return voids.flatMap(({ solid, walls }) => {
		const rings = solid.faces.map((face) => face.map((id) => solid.points[id]));
		const open = [...walls.map((index): FacePlane => frames[index]), roof].filter((plane) =>
			rings.some((ring) => lies(ring, plane))
		);
		const levels = solid.points.map(({ y }) => y);
		const reach = SHADE_SHARE * (Math.max(...levels) - Math.min(...levels));
		const shade = (point: Vector3) =>
			apertureCavity(reach, Math.max(0, Math.min(...open.map((plane) => behind(point, plane)))));
		return rings
			.filter((ring) => !open.some((plane) => lies(ring, plane)))
			.map((ring) => ({ ring: ring.toReversed(), shade }));
	});
}

/** Faces of the voids that lie in one plane, with stations along a direction of it. */
export function mouthsIn(
	voids: readonly CarvedVoid[],
	{ origin, normal, along }: FacePlane & Pick<WallFrame, 'along'>
): SurfacePoint[][] {
	return voids.flatMap(({ solid }) =>
		solid.faces
			.map((face) => face.map((id) => solid.points[id]))
			.filter((ring) => lies(ring, { origin, normal }))
			.map((ring) => faceStations(ring, origin, along))
	);
}

/** Adds the station along a direction, and the occlusion if given, to the corners of a face. */
export function faceStations(
	ring: readonly Vector3[],
	origin: Vector3,
	along: Vector3,
	shade: CutFace['shade'] = () => 0
): SurfacePoint[] {
	return ring.map((point) => ({
		point,
		u: point.clone().sub(origin).dot(along),
		ao: shade(point)
	}));
}

/** Whether all points lie in a plane. */
export function lies(ring: readonly Vector3[], plane: FacePlane): boolean {
	return ring.every((point) => Math.abs(behind(point, plane)) < ON_PLANE);
}

/** Depth of a point behind a plane in meters. */
function behind(point: Vector3, { origin, normal }: FacePlane): number {
	return origin.clone().sub(point).dot(normal);
}
