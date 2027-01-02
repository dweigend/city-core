/**
 * Moves the local faces of a building to its place in the world. All results hold plain arrays:
 * engines read frozen ones many times slower, and planning reads these vectors per raster cell.
 */

import type { Scope } from '../../envelope/envelope-scope.ts';
import type { Vec2, Vec3 } from '../../ports.ts';
import type { SurfaceRect } from '../contracts/surfaces.ts';
import type { PlacedBuilding } from './placed-buildings.ts';

type Pose = Pick<PlacedBuilding, 'position' | 'rotationY' | 'scale'>;

/** Root scope in world meters, with the stretch of its local `(u, v)` axes. */
export interface PlacedScope {
	readonly root: Scope;
	readonly stretch: Vec2;
}

/** World XZ footprint of a local ring. */
export function placeRing(pose: Pose, ring: readonly Vec2[]): readonly Vec2[] {
	if (isAtOrigin(pose)) return ring.map(([x, z]) => [x, z]);
	return ring.map(([x, z]) => {
		const [worldX, , worldZ] = placePoint(pose, [x, 0, z]);
		return [worldX, worldZ];
	});
}

/** World elevation of a local height. */
export function placeHeight({ position, scale }: Pose, y: number): number {
	return position[1] + scale[1] * y;
}

/** Copy of a scope whose frame vectors are plain arrays. */
export function unfrozenScope(root: Scope): Scope {
	const copy = ([x, y, z]: Vec3): Vec3 => [x, y, z];
	return {
		...root,
		...{ origin: copy(root.origin), u: copy(root.u), v: copy(root.v), w: copy(root.w) }
	};
}

/** Root scope in the world. Its axes stay unit vectors, and its size takes the scale. */
export function placeScope(pose: Pose, root: Scope): PlacedScope {
	if (isAtOrigin(pose)) return { root: unfrozenScope(root), stretch: [1, 1] };
	const { rotationY, scale } = pose;
	const along = (axis: Vec3): Vec3 => rotate(rotationY, multiply(axis, scale));
	const [u, v] = [along(root.u), along(root.v)];
	const stretch: Vec2 = [Math.hypot(...u), Math.hypot(...v)];
	// A normal takes the inverse scale, otherwise it would lean on stretched oblique walls.
	const inverse: Vec3 = [1 / scale[0], 1 / scale[1], 1 / scale[2]];
	const [width, height, depth] = root.size;
	const placed = {
		...root,
		origin: placePoint(pose, root.origin),
		u: unit(u),
		v: unit(v),
		w: unit(rotate(rotationY, multiply(root.w, inverse))),
		size: [width * stretch[0], height * stretch[1], depth] as const,
		topOffset: root.topOffset * stretch[0],
		topSpan: root.topSpan * stretch[0],
		y0: placeHeight(pose, root.y0),
		y1: placeHeight(pose, root.y1)
	};
	return { root: placed, stretch };
}

/** Stretches local rectangles with the face that carries them. */
export function stretchRects<Rect extends SurfaceRect>(
	rects: readonly Rect[],
	[u, v]: Vec2
): readonly Rect[] {
	if (u === 1 && v === 1) return rects;
	return rects.map((rect) => ({
		...rect,
		...{ u0: rect.u0 * u, u1: rect.u1 * u, v0: rect.v0 * v, v1: rect.v1 * v }
	}));
}

function placePoint({ position, rotationY, scale }: Pose, point: Vec3): Vec3 {
	const [x, y, z] = rotate(rotationY, multiply(point, scale));
	return [x + position[0], y + position[1], z + position[2]];
}

function isAtOrigin({ position, rotationY, scale }: Pose): boolean {
	return (
		rotationY === 0 && position.every((value) => value === 0) && scale.every((value) => value === 1)
	);
}

function rotate(angle: number, [x, y, z]: Vec3): Vec3 {
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
	return [x * cos + z * sin, y, z * cos - x * sin];
}

function multiply(a: Vec3, b: Vec3): Vec3 {
	return [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
}

function unit([x, y, z]: Vec3): Vec3 {
	const length = Math.hypot(x, y, z);
	return [x / length, y / length, z / length];
}
