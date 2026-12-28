/** Closed wall-plane panels, perforations and sloping reveals shared by the cellular skins. */

import { ShapeUtils } from 'three/src/extras/ShapeUtils.js';
import type { Vector2 } from 'three/src/math/Vector2.js';
import type { MaterialRole } from '../../facade/facade-types.ts';
import type { Point } from '../core/eco-curve.ts';
import type { OrganicSurface } from '../core/eco-surface.ts';

/** Extrudes a counterclockwise outline and an optional through-hole between two planes. */
export function panel(
	surface: OrganicSurface,
	role: MaterialRole,
	border: Vector2[],
	back: number,
	front: number,
	hole: Vector2[] = [],
	throat: Vector2[] = hole
): void {
	face(surface, role, border, back, false, throat);
	sides(surface, role, border, back, border, front);
	face(surface, role, border, front, true, hole);
	if (hole.length > 0) sides(surface, role, hole, front, throat, back);
}

/** Triangulates a flat cap, optionally leaving a void for an inset or a through-hole. */
export function face(
	surface: OrganicSurface,
	role: MaterialRole,
	border: Vector2[],
	z: number,
	isFront: boolean,
	hole: Vector2[] = []
): void {
	const points = [...border, ...hole].map(({ x, y }): Point => [x, y, z]);
	const triangles = ShapeUtils.triangulateShape(border, hole.length > 0 ? [hole] : []);
	for (const [first, second, third] of triangles) {
		const order = isFront ? [first, second, third] : [third, second, first];
		surface.quad(role, ...points[order[0]], ...points[order[1]], ...points[order[2]]);
	}
}

/** Connects corresponding edges. Running from front to back produces a recess. */
export function sides(
	surface: OrganicSurface,
	role: MaterialRole,
	start: Vector2[],
	z0: number,
	end: Vector2[],
	z1: number
): void {
	const ring = (points: Vector2[], z: number) =>
		[...points, points[0]].map(({ x, y }): Point => [x, y, z]);
	surface.loft(role, [ring(start, z0), ring(end, z1)], true);
}
