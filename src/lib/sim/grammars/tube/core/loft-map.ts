/**
 * Maps planned points onto a lofted wall. Heights stay level, x follows the shrinking ring and z
 * leaves the surface along mitred station offsets, so neighboring walls keep sharing every corner.
 */

import type { Vec2 } from '../../../ports.ts';
import { clamp } from '../../facade/storey-bays.ts';
import type { TierLoft } from './tier-loft.ts';
import type { Point, TubeWall } from './tube-types.ts';
import { cross, minus, mix, normalize } from './vector-math.ts';
import { fromTier, toLocal, toTier } from './wall-frame.ts';

/** Wall-local ends of a wall at one height and depth. */
interface LoftRow {
	readonly start: Vec2;
	readonly end: Vec2;
	/** Planned position along the wall between both ends, `[0, 1]` within the wall. */
	readonly t: number;
	/** Lofted length per planned length. */
	readonly scale: number;
}

/** Bends closer than this to the edge of a part do not cut it, in meters. */
const MIN_CUT = 0.02;
/** Tolerance at the seams between two sectors. */
const SEAM = 1e-4;
/** Step of the numeric derivative in meters. */
const STEP = 1e-3;

/** Lofts a wall-local point; the result stays in the rigid frame of the same wall. */
export function loftPoint(wall: TubeWall, point: Point): Point {
	if (!wall.loft) return point;
	const { start, end, t } = rowAt(wall, wall.loft, point);
	return [mix(start[0], end[0], t), point[1], mix(start[1], end[1], t)];
}

/** Lofts a smooth normal with the cofactors of the local derivative. */
export function loftNormal(wall: TubeWall, at: Point, [nx, ny, nz]: Point): Point {
	const origin = loftPoint(wall, at);
	const derivative = (dx: number, dy: number, dz: number) =>
		minus(loftPoint(wall, [at[0] + dx, at[1] + dy, at[2] + dz]), origin);
	const [x, y, z] = [derivative(STEP, 0, 0), derivative(0, STEP, 0), derivative(0, 0, STEP)];
	const [a, b, c] = [cross(y, z), cross(z, x), cross(x, y)];
	const along = (axis: 0 | 1 | 2) => a[axis] * nx + b[axis] * ny + c[axis] * nz;
	return normalize([along(0), along(1), along(2)]);
}

/** Lofted length along the wall per planned length at a point, at most `1`. */
export function loftScale(wall: TubeWall, point: Point): number {
	return wall.loft ? Math.min(1, rowAt(wall, wall.loft, point).scale) : 1;
}

/** Horizontal meters per planned meter of depth in front of a wall. */
export function loftStretch({ loft, edgeIndex }: TubeWall, y: number): number {
	if (!loft) return 1;
	const { lower, upper, t } = bandAt(loft, y);
	return mix(lower.stretch[edgeIndex], upper.stretch[edgeIndex], t);
}

/** Heights strictly inside a range at which the profile bends. */
export function bendsBetween({ loft }: TubeWall, y0: number, y1: number): number[] {
	if (!loft) return [];
	return loft.stations.map(({ y }) => y).filter((y) => y > y0 + MIN_CUT && y < y1 - MIN_CUT);
}

/** Wall whose sector holds a point of the reference prism, with the point in its frame. */
export function sectorOf(
	walls: readonly TubeWall[],
	host: TubeWall,
	point: Point
): { readonly wall: TubeWall; readonly at: Point } {
	if (isInSector(host, point)) return { wall: host, at: point };
	const shared = toTier(host, point);
	for (const wall of walls) {
		const at = fromTier(wall, shared);
		if (isInSector(wall, at)) return { wall, at };
	}
	return { wall: host, at: point };
}

function isInSector(wall: TubeWall, at: Point): boolean {
	const { t } = planRow(wall, at);
	return t > -SEAM && t < 1 + SEAM && at[2] > -SEAM;
}

/** Stations around a height and the position between them. */
function bandAt({ stations }: TierLoft, y: number) {
	let k = 0;
	while (k < stations.length - 2 && y > stations[k + 1].y) k++;
	const [lower, upper] = [stations[k], stations[k + 1]];
	return { lower, upper, t: clamp((y - lower.y) / (upper.y - lower.y), 0, 1) };
}

/** Position between both mitred ends of the planned wall. */
function planRow({ cuts, width }: TubeWall, [x, , z]: Point) {
	const start = (cuts.start?.[0] ?? 0) * z;
	const length = Math.max(MIN_CUT, width + (cuts.end?.[0] ?? 0) * z - start);
	return { t: (x - start) / length, length };
}

function rowAt(wall: TubeWall, loft: TierLoft, point: Point): LoftRow {
	const { lower, upper, t: rise } = bandAt(loft, point[1]);
	const cornerAt = (i: number): Vec2 => {
		const at = (axis: 0 | 1) =>
			mix(lower.ring[i][axis], upper.ring[i][axis], rise) +
			mix(lower.mitres[i][axis], upper.mitres[i][axis], rise) * point[2];
		return toLocal(wall, [at(0), at(1)]);
	};
	const start = cornerAt(wall.edgeIndex);
	const end = cornerAt((wall.edgeIndex + 1) % lower.ring.length);
	const { t, length } = planRow(wall, point);
	return { start, end, t, scale: (end[0] - start[0]) / length };
}
