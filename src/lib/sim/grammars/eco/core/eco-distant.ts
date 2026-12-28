/** Coarse facade of the structure systems at LOD 2: slab edges and pilasters on procedural cells. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { at, type Point, type Profile } from './eco-curve.ts';
import { buildBackdrop, type FrameWall } from './eco-frame.ts';
import type { OrganicSurface } from './eco-surface.ts';

/** Coarse relief at LOD 2, in meters. */
export interface DistantRelief {
	/** Projection of the slab edges by wall position. */
	readonly reach: Profile;
	/** Height of the slab edges. */
	readonly drop: number;
	/** Half width and projection of the pilasters; `0` leaves them out. */
	readonly pilaster: number;
}

/** Slab edges beyond this count leave no triangles for pilasters. */
const MAX_PILASTER_LEVELS = 4;

/** Builds the LOD 2 facade: procedural cells behind wedge-shaped slab edges and pilasters. */
export function buildDistantFacade(frame: FrameWall, relief: DistantRelief): void {
	const { wall, opaque, borders, groups, tier } = frame;
	const { reach, drop, pilaster } = relief;
	buildBackdrop(frame, 0);
	const [near, far] = [wall.mitreZone, wall.width - wall.mitreZone];
	const columns = near < far ? [0, near, far, wall.width] : [0, wall.width];
	opaque.paint(0.5, 0.1, 0.95);
	for (const { y1 } of groups.slice(0, -1)) {
		opaque.sweep([MaterialRole.trim, MaterialRole.trim, null], columns, (x) => [
			[0, y1 - drop],
			[at(reach, x), y1],
			[0, y1]
		]);
	}
	if (pilaster === 0 || groups.length > MAX_PILASTER_LEVELS) return;
	for (const x of borders) buildPilaster(opaque, x, pilaster, [tier.facadeY0, tier.height]);
}

/** Wedge-shaped pilaster against a flush wall. */
function buildPilaster(
	opaque: OrganicSurface,
	x: number,
	half: number,
	[y0, y1]: readonly [number, number]
): void {
	const outline = (y: number): Point[] => [
		[x - half, y, 0],
		[x, y, half],
		[x + half, y, 0]
	];
	const lid = (y: number): Point[] => [
		[x - half, y, 0],
		[x, y, 0],
		[x + half, y, 0]
	];
	for (const rows of [
		[lid(y0), outline(y0)],
		[outline(y0), outline(y1)],
		[outline(y1), lid(y1)]
	]) {
		opaque.loft(MaterialRole.timber, rows);
	}
}
