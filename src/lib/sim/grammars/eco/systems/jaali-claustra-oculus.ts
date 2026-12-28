/** Circular terracotta oculus in a porous screen: a crisp ring around a dark opening. */

import { MaterialRole } from '../../facade/facade-types.ts';
import type { Point, Point2 } from '../core/eco-curve.ts';
import { clamp } from '../core/eco-layout.ts';
import { buildFacet } from '../core/eco-member.ts';
import type { WallField } from '../core/eco-opening.ts';
import type { OrganicSurface } from '../core/eco-surface.ts';

/** Circle in the wall plane, in meters. */
export interface Oculus {
	readonly x: number;
	readonly y: number;
	/** Radius of the clear opening. */
	readonly radius: number;
	/** Sides of the polygon. */
	readonly sides: number;
}

/** Depths of the ring and of the dark wall behind it, in meters. */
export interface OculusDepths {
	readonly back: number;
	readonly front: number;
	readonly wall: number;
}

/** `matMeta.z` of terracotta masonry. */
const TERRACOTTA = 0.5;
/** Width of the ring in the wall plane, and the fall of its chamfered face. */
const RING = 0.2;
const CHAMFER = 0.05;
/** Radius over the shorter side of the field. */
const SIZE = 0.27;
/** Share of the room that the ring may use, and its triangles per side with the dark disc. */
const RING_SHARE = 0.36;
const SIDE_TRIANGLES = 7;
/** Fewest sides that still read as a circle. */
const MIN_SIDES = 12;

/** Places an oculus in the middle of a field. */
export function planOculus({ x0, x1, y0, y1 }: WallField, room: number): Oculus {
	return {
		x: (x0 + x1) / 2,
		y: (y0 + y1) / 2,
		radius: Math.min(x1 - x0, y1 - y0) * SIZE,
		sides: clamp(Math.floor((room * RING_SHARE) / SIDE_TRIANGLES), MIN_SIDES, 16)
	};
}

/** Triangles of the ring and its dark disc. */
export function oculusTriangles({ sides }: Oculus): number {
	return sides * SIDE_TRIANGLES;
}

/** Builds the ring and a dark disc on the wall behind it. */
export function buildOculus(surface: OrganicSurface, oculus: Oculus, depths: OculusDepths): void {
	const { back, front, wall } = depths;
	const { radius } = oculus;
	const role = MaterialRole.accent;
	const crest = circle(oculus, radius, front);
	const rim = circle(oculus, radius + RING, front - CHAMFER);
	const foot = circle(oculus, radius, back);
	surface.paint(0.78, TERRACOTTA, 0.97);
	surface.loft(role, [rim, crest], true);
	surface.paint(0.4, TERRACOTTA, 0.7);
	surface.loft(role, [crest, foot], true);
	// The slanted back hides behind the ring, so that bars may end anywhere within its width.
	surface.loft(role, [foot, rim], true);
	buildDisc(surface, { ...oculus, radius: radius * 1.2 }, wall);
}

/** Dark disc, which stands for the whole oculus at LOD 1. */
export function buildDisc(surface: OrganicSurface, oculus: Oculus, z: number): void {
	surface.paint(0.5, 0.1, 0.35);
	buildFacet(surface, MaterialRole.spandrel, circle(oculus, oculus.radius, z).slice(1));
}

/** Parts of a bar outside of the ring; `half` is the half width of the bar. */
export function outsideOculus(
	[from, to]: readonly [Point2, Point2],
	{ x, y, radius }: Oculus,
	half: number
): (readonly [Point2, Point2])[] {
	const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
	const [ux, uy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
	const [dx, dy] = [x - from[0], y - from[1]];
	const [along, across] = [dx * ux + dy * uy, Math.abs(dx * uy - dy * ux)];
	// The polygon lies within its circle; a bar may touch it with its inner edge.
	const reach = radius + RING * 0.2;
	const chord = reach ** 2 - Math.max(0, across - half) ** 2;
	if (chord <= 0) return [[from, to]];
	const at = (t: number): Point2 => [from[0] + ux * t, from[1] + uy * t];
	const [enter, leave] = [along - Math.sqrt(chord), along + Math.sqrt(chord)];
	const parts: (readonly [Point2, Point2])[] = [];
	if (enter > half) parts.push([from, at(enter)]);
	if (leave < length - half) parts.push([at(leave), to]);
	return parts;
}

/** Closed counterclockwise polygon on a circle. */
function circle({ x, y, sides }: Oculus, radius: number, z: number): Point[] {
	const ring = Array.from({ length: sides }, (_, i): Point => {
		const angle = ((i + 0.5) * 2 * Math.PI) / sides;
		return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, z];
	});
	return [...ring, ring[0]];
}
