/** Free distances from a wall point along the wall normal to the other walls of a tier. */

import type { Scope } from '../../../envelope/envelope-scope.ts';
import type { TubeTier, TubeWall } from './tube-types.ts';
import { toPlan } from './wall-frame.ts';

/** Tolerance at wall ends in meters. */
const CONTACT = 1e-3;

/** Free distance over the roof from a wall point to the opposite wall in meters. */
export function roofDepth({ scopes }: Pick<TubeTier, 'scopes'>, wall: TubeWall, x: number): number {
	return rayLength(scopes, wall, x, -1);
}

/** Distance from `(x, 0)` along the normal (`1` out, `-1` in) to the next wall, else `Infinity`. */
export function rayLength(
	scopes: readonly Scope[],
	wall: TubeWall,
	x: number,
	side: 1 | -1
): number {
	const { w } = wall.scope;
	const [px, pz] = toPlan(wall, [x, 0]);
	const [dx, dz] = [w[0] * side, w[2] * side];
	let nearest = Infinity;
	for (const other of scopes) {
		const cross = dx * other.u[2] - dz * other.u[0];
		if (other === wall.scope || Math.abs(cross) < 1e-9) continue;
		const [ox, oz] = [other.origin[0] - px, other.origin[2] - pz];
		const along = (ox * dz - oz * dx) / cross;
		const distance = (ox * other.u[2] - oz * other.u[0]) / cross;
		const isHit = along > -CONTACT && along < other.size[0] + CONTACT && distance > CONTACT;
		if (isHit) nearest = Math.min(nearest, distance);
	}
	return nearest;
}
