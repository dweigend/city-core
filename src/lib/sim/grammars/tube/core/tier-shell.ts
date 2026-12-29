/** Closes every tier: roof and floor caps, party walls, plinth and parapet. */

import { ShapeUtils } from 'three/src/extras/ShapeUtils.js';
import { Vector2 } from 'three/src/math/Vector2.js';
import type { ProfileStation } from '../../../envelope/volume-profile.ts';
import type { Vec2 } from '../../../ports.ts';
import { PAINT, type TubePaint } from '../tube-paints.ts';
import { TubeBrush } from './tube-brush.ts';
import type { DrawContext, Point, TubeTier, TubeWall } from './tube-types.ts';
import { fromTier } from './wall-frame.ts';
import { roofDepth } from './wall-rays.ts';

/** Height of the parapet above the roof in meters; roof crossings of ducts must clear it. */
export const PARAPET = 0.5;
const PARAPET_DEPTH = 0.2;

/** Builds both caps, all party walls and the plinth `[0, facadeY0]`. */
export function tierShell(context: DrawContext, tier: TubeTier, roofPaint: TubePaint): void {
	const { height, facadeY0, walls, roof, loft, volume } = tier;
	const brush = tierBrush(context, tier);
	if (roof) loftedRoof(context, tier, roof, roofPaint);
	else fillRing(brush, { y: height, ring: volume.ring }, roofPaint, true);
	fillRing(brush, { y: 0, ring: loft?.stations[0].ring ?? volume.ring }, PAINT.soffit, false);
	for (const wall of walls) {
		const top = wall.isParty ? height : facadeY0;
		new TubeBrush(context, wall).panel(PAINT.concrete, 0, wall.width, 0, top, 0);
	}
}

/** Rigid brush for surfaces of the whole tier, which end at the footprint and not at party planes. */
export function tierBrush(context: DrawContext, { walls }: TubeTier): TubeBrush {
	const { loft, ...wall } = walls[0];
	return new TubeBrush(context, { ...wall, partyPlanes: [] });
}

/** Whether a wall of the tier ends in a parapet instead of another tier. */
export function hasParapet(tier: TubeTier, wall: TubeWall): boolean {
	return !tier.isCovered && !wall.isParty && roofDepth(tier, wall, wall.width / 2) >= 1;
}

/** Closed parapet over the wall of a brush, mitred at both corners. */
export function parapet(brush: TubeBrush, { height }: TubeTier): void {
	const profile = { y0: height, y1: height + PARAPET, z0: -PARAPET_DEPTH, z1: 0 };
	brush.rail(PAINT.steel, profile);
}

/** Closes a lofted tier above its facade: flat, with a podium, or along the profile to its tip. */
function loftedRoof(context: DrawContext, tier: TubeTier, roof: TubeTier, paint: TubePaint): void {
	const { walls, height, isCovered } = roof;
	const { ring } = roof.volume;
	const brush = tierBrush(context, roof);
	if (isCovered && !tier.isCovered) {
		steepTip(brush, [{ y: tier.height, ring }, ...(tier.loft?.tip ?? [])], paint);
		return;
	}
	for (const wall of walls) {
		const side = new TubeBrush(context, wall);
		side.panel(PAINT.concrete, 0, wall.width, tier.height, height, 0);
	}
	fillRing(brush, { y: height, ring }, paint, true);
}

/** Skins the rings of a steep tip and closes the last one. */
function steepTip(brush: TubeBrush, rings: readonly ProfileStation[], paint: TubePaint): void {
	const at = ({ y, ring }: ProfileStation, i: number): Point => {
		const [x, z] = ring[i % ring.length];
		return fromTier(brush.wall, [x, y, z]);
	};
	rings.slice(1).forEach((upper, k) => {
		const lower = rings[k];
		lower.ring.forEach((_, i) => {
			brush.face(paint, at(lower, i), at(lower, i + 1), at(upper, i + 1), at(upper, i));
		});
	});
	fillRing(brush, rings[rings.length - 1], paint, true);
}

/** Triangulates a ring at its height, facing up or down. */
export function fillRing(
	brush: TubeBrush,
	{ y, ring }: ProfileStation,
	paint: TubePaint,
	isUp: boolean
): void {
	const points = ring.map(([x, z]) => new Vector2(x, z));
	for (const face of ShapeUtils.triangulateShape(points, [])) {
		const corners = face.map((i) => fromTier(brush.wall, [ring[i][0], y, ring[i][1]]));
		const [a, b, c] = face.map((i): Vec2 => ring[i]);
		// A positive XZ area faces down, because X × Z points to -Y.
		const isDown = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
		brush.face(paint, ...(isDown === isUp ? corners.toReversed() : corners));
	}
}
