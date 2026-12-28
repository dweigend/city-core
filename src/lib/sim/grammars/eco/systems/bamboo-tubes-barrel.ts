/** Round shells of the bamboo tubes with unrolled weave coordinates, true to their shape at corners. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { type Point, type Point2, ring } from '../core/eco-curve.ts';
import type { EcoWall } from '../core/eco-layout.ts';
import type { Vertex } from '../core/eco-polygon.ts';
import type { OrganicSurface } from '../core/eco-surface.ts';

/** Circle in a plane parallel to the wall, in meters. */
export interface Hoop {
	readonly x: number;
	readonly y: number;
	readonly radius: number;
	readonly z: number;
	readonly sides: number;
}

/** `matMeta.z` of woven bamboo. */
export const WEAVE = 0.5;

/**
 * Compensates the corner mitre, which would shear and widen a barrel next to a building corner.
 * Drum facets keep their mitre, because barrels may cross the joint between two facets.
 */
export function squared(wall: EcoWall, [x, y, z]: Point): Point {
	const { cuts, joints, facets, width, mitreZone } = wall;
	if (facets > 1) return [x, y, z];
	const isInside = z < 0;
	if (x < mitreZone) {
		const shift = joints.start || isInside ? z * (cuts.start?.[0] ?? 0) : 0;
		return [(x - shift) / (1 - shift / mitreZone), y, z];
	}
	const rest = width - x;
	if (rest >= mitreZone) return [x, y, z];
	const shift = joints.end || isInside ? -z * (cuts.end?.[0] ?? 0) : 0;
	return [width - (rest - shift) / (1 - shift / mitreZone), y, z];
}

/** Closed counterclockwise outline of a hoop. */
export function hoopPoints(wall: EcoWall, { x, y, radius, z, sides }: Hoop): Point[] {
	return ring(sides, (cos, sin) => squared(wall, [x + radius * cos, y + radius * sin, z]));
}

/** Woven shell between two hoops with the same axis; the weave runs evenly around it. */
export function buildWovenShell(surface: OrganicSurface, back: Hoop, front: Hoop): void {
	const corner = ({ x, y, radius, z, sides }: Hoop, i: number): Vertex => {
		const angle = (i / sides - 0.25) * Math.PI * 2;
		const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
		const place = squared(surface.wall, [x + radius * cos, y + radius * sin, z]);
		return [...place, cos, sin, 0, angle * radius, z];
	};
	for (let i = 0; i < front.sides; i++) {
		const corners = [corner(back, i), corner(back, i + 1), corner(front, i + 1), corner(front, i)];
		surface.patch(MaterialRole.timber, corners);
	}
}

/** Smooth bands between consecutive hoops with creased edges in between. */
export function buildBands(surface: OrganicSurface, hoops: readonly Hoop[]): void {
	const rings = hoops.map((hoop) => hoopPoints(surface.wall, hoop));
	for (let i = 1; i < rings.length; i++) {
		surface.loft(MaterialRole.timber, [rings[i - 1], rings[i]], true);
	}
}

/** Half width of a circle at a height above or below its center. */
export function chordAt(radius: number, [y, center]: Point2): number {
	return Math.sqrt(Math.max(0, radius * radius - (y - center) ** 2));
}
