/** Bends the center line of a pipe with the profile of a lofted wall. */

import { bendsBetween, loftPoint, loftScale, sectorOf } from './loft-map.ts';
import type { Point, TubeWall } from './tube-types.ts';
import { mix, mixPoint } from './vector-math.ts';
import { toLocal, toPlan } from './wall-frame.ts';

/** Center line with one radius per point. */
export interface PipeLine {
	readonly path: readonly Point[];
	readonly radii: readonly number[];
}

/** Wall that hosts a line, its neighbors, and whether radii stay in true meters. */
interface LoftHost {
	readonly wall: TubeWall;
	readonly walls: readonly TubeWall[];
	readonly isTrueSize: boolean;
}

/** Positions at which long true-size diagonals follow the taper. */
const DIAGONAL_SPLITS = [0.25, 0.5, 0.75] as const;

/** Lofts a planned line with its radii into the rigid frame of the host wall. */
export function loftLine(host: LoftHost, { path, radii }: PipeLine): PipeLine {
	const lofted: { readonly path: Point[]; readonly radii: number[] } = { path: [], radii: [] };
	const add = (at: Point, radius: number) => {
		const { wall, at: local } = sectorOf(host.walls, host.wall, at);
		const [x, y, z] = loftPoint(wall, local);
		const [u, w] = wall === host.wall ? [x, z] : toLocal(host.wall, toPlan(wall, [x, z]));
		lofted.path.push([u, y, w]);
		lofted.radii.push(host.isTrueSize ? radius : radius * loftScale(wall, local));
	};
	path.forEach((to, i) => {
		const from = path[i - 1];
		const splits = from ? splitsOf(host, from, to) : [];
		for (const t of splits) add(mixPoint(from, to, t), mix(radii[i - 1], radii[i], t));
		add(to, radii[i]);
	});
	return lofted;
}

/** Positions inside a leg at which it follows a bend. */
function splitsOf({ wall, isTrueSize }: LoftHost, from: Point, to: Point): readonly number[] {
	const rise = to[1] - from[1];
	const bends = bendsBetween(wall, Math.min(from[1], to[1]), Math.max(from[1], to[1]));
	const isDiagonal = Math.abs(rise) > 1 && Math.hypot(to[0] - from[0], to[2] - from[2]) > 1;
	if (isTrueSize && isDiagonal && bends.length === 0) return DIAGONAL_SPLITS;
	return bends.map((y) => (y - from[1]) / rise).toSorted((a, b) => a - b);
}
