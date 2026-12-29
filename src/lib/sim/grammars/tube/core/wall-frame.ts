/** Changes between the metric frame of a wall and the shared space of its tier (A9). */

import type { Vec2, Vec3 } from '../../../ports.ts';
import type { TubeWall } from './tube-types.ts';

/** Expresses a world XZ point as `(x, z)` in the frame of a wall. */
export function toLocal({ scope: { origin, u, w } }: TubeWall, [px, pz]: Vec2): Vec2 {
	const [dx, dz] = [px - origin[0], pz - origin[2]];
	return [dx * u[0] + dz * u[2], dx * w[0] + dz * w[2]];
}

/** Expresses `(x, z)` of a wall as a world XZ point. */
export function toPlan({ scope: { origin, u, w } }: TubeWall, [x, z]: Vec2): Vec2 {
	return [origin[0] + u[0] * x + w[0] * z, origin[2] + u[2] * x + w[2] * z];
}

/** Lifts a wall-local point into tier space: XZ is world space and y stays tier-local. */
export function toTier(wall: TubeWall, [x, y, z]: Vec3): Vec3 {
	const [px, pz] = toPlan(wall, [x, z]);
	return [px, y, pz];
}

/** Expresses a point in tier space in the frame of a wall. */
export function fromTier(wall: TubeWall, [px, y, pz]: Vec3): Vec3 {
	const [x, z] = toLocal(wall, [px, pz]);
	return [x, y, z];
}

/** Position of a wall end at depth `z`, on the corner bisector that both neighbors share. */
export function mitredEnd(
	{ cuts, joints, width }: TubeWall,
	side: 'start' | 'end',
	z: number
): number {
	const cut = joints[side] || z < 0 ? (cuts[side]?.[0] ?? 0) : 0;
	return (side === 'start' ? 0 : width) + cut * z;
}
