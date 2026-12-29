/** Rounds the inner corners of polylines with smooth or coarsely mitred arcs. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { FacadeLod } from '../../facade/facade-types.ts';
import type { Point } from '../core/tube-types.ts';

/** Corner treatment of `bendPath()`. */
export interface BendStyle {
	/** Radius of the center line in meters, reduced on short legs. */
	readonly radius: number;
	/** Keeps coarse 45° mitres at every LOD. */
	readonly isFaceted?: boolean;
}

/** Largest turn per mitre and LOD in radians. */
const BEND_STEPS: Readonly<Record<FacadeLod, number>> = {
	0: Math.PI / 6,
	1: Math.PI / 4,
	2: Math.PI / 2
};
/** Largest share of a leg that one arc may take. */
const MAX_REACH = 0.49;

/** Replaces the inner corners of a polyline with arcs. */
export function bendPath(path: readonly Point[], style: BendStyle, lod: FacadeLod): Point[] {
	const step = style.isFaceted ? Math.max(BEND_STEPS[1], BEND_STEPS[lod]) : BEND_STEPS[lod];
	const points = path.map((point) => new Vector3(...point));
	return points.flatMap((corner, i) => {
		if (i === 0 || i === points.length - 1) return [path[i]];
		return arcAt([points[i - 1], corner, points[i + 1]], style.radius, step);
	});
}

/** Points of the arc that rounds the middle corner, including both tangent points. */
function arcAt(
	[from, corner, to]: readonly [Vector3, Vector3, Vector3],
	radius: number,
	step: number
): Point[] {
	const [before, after] = [corner.clone().sub(from), to.clone().sub(corner)];
	const room = Math.min(before.length(), after.length()) * MAX_REACH;
	before.normalize();
	after.normalize();
	const angle = before.angleTo(after);
	const count = Math.round(angle / step);
	if (count < 2) return [corner.toArray()];
	const reach = Math.min(room, radius * Math.tan(angle / 2));
	const actual = reach / Math.tan(angle / 2);
	const start = corner.clone().addScaledVector(before, -reach);
	const inward = after.clone().projectOnPlane(before).normalize();
	return Array.from({ length: count + 1 }, (_, i) => {
		const turn = (angle * i) / count;
		return start
			.clone()
			.addScaledVector(before, actual * Math.sin(turn))
			.addScaledVector(inward, actual * (1 - Math.cos(turn)))
			.toArray();
	});
}
