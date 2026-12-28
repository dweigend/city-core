/** Closed low-poly geodesic spheres and the tapered necks that bridge them. */

import type { MaterialRole } from '../../facade/facade-types.ts';
import { type Point, tubeRings } from './eco-curve.ts';
import type { OrganicSurface } from './eco-surface.ts';

/** Sphere in wall-local meters. */
export interface GeodesicSphere {
	readonly center: Point;
	readonly radius: number;
}

type Triangle = readonly [Point, Point, Point];

/** Triangles of a sphere at LOD 0 and beyond. */
export const SPHERE_TRIANGLES = [80, 8] as const;
/** Sides of a neck at LOD 0 and beyond. */
const NECK_SIDES = [8, 4] as const;
/** Triangles of a neck with both lids at LOD 0 and beyond. */
export const NECK_TRIANGLES = NECK_SIDES.map((sides) => 4 * sides - 4);
/** Radius of a neck, and depth of its lid from the center, in sphere radii: always inside the sphere. */
const NECK_RADIUS = [0.68, 0.46] as const;
const NECK_ROOT = [0.52, 0.36] as const;
/** Enlarges the octahedron, so that both levels cover about the same area. */
const COARSE_SCALE = 1.14;
const TURN = Math.PI * 2;

/**
 * Builds a closed sphere with smooth normals. `uv.x` is the way around the equator in meters, `uv.y`
 * the height above the lowest point in diameters, `[0, 1]`.
 */
export function buildGeodesicSphere(
	surface: OrganicSurface,
	role: MaterialRole,
	{ center, radius }: GeodesicSphere
): void {
	const isFine = surface.lod === 0;
	const size = isFine ? radius : radius * COARSE_SCALE;
	for (const corners of isFine ? FINE_SPHERE : COARSE_SPHERE) {
		const [a, b, c] = corners;
		const middle = Math.atan2(a[2] + b[2] + c[2], a[0] + b[0] + c[0]);
		surface.patch(
			role,
			corners.map(([x, y, z]) => {
				const isPole = Math.hypot(x, z) < 1e-6;
				const angle = isPole ? middle : nearest(Math.atan2(z, x), middle);
				const place = (i: number, offset: number) => center[i] + offset * size;
				return [place(0, x), place(1, y), place(2, z), x, y, z, angle * radius, (y + 1) / 2];
			})
		);
	}
}

/**
 * Builds a closed neck whose lids lie inside both spheres. Its `uv.y` starts as the height within
 * the first sphere and ends as the height within the second, so a liquid level runs through.
 */
export function buildGeodesicNeck(
	surface: OrganicSurface,
	role: MaterialRole,
	from: GeodesicSphere,
	to: GeodesicSphere
): void {
	const level = surface.lod === 0 ? 0 : 1;
	const sides = NECK_SIDES[level];
	const ends = [rootOf(from, to, NECK_ROOT[level]), rootOf(to, from, NECK_ROOT[level])];
	const radii = [from.radius, to.radius].map((radius) => radius * NECK_RADIUS[level]);
	const rings = tubeRings(ends, (t) => radii[t], sides);
	const vertex = (end: number, side: number, normal?: Point) => {
		const { center, radius } = end === 0 ? from : to;
		const [x, y, z] = rings[end][side];
		const [nx, ny, nz] = normal ?? [x - ends[end][0], y - ends[end][1], z - ends[end][2]];
		const height = (y - center[1]) / radius / 2 + 0.5;
		return [x, y, z, nx, ny, nz, (side / sides) * TURN * radii[end], height] as const;
	};
	for (let i = 0; i < sides; i++) {
		surface.patch(role, [vertex(0, i), vertex(0, i + 1), vertex(1, i + 1), vertex(1, i)]);
	}
	for (let i = 1; i + 1 < sides; i++) {
		surface.patch(role, [vertex(0, 0, FLAT), vertex(0, i + 1, FLAT), vertex(0, i, FLAT)]);
		surface.patch(role, [vertex(1, 0, FLAT), vertex(1, i, FLAT), vertex(1, i + 1, FLAT)]);
	}
}

/** Zero normal: flat shading. */
const FLAT: Point = [0, 0, 0];

/** Center of the lid at the end of a neck. */
function rootOf(from: GeodesicSphere, to: GeodesicSphere, share: number): Point {
	const [a, b] = [from.center, to.center];
	const reach = (share * from.radius) / Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
	const place = (i: number) => a[i] + (b[i] - a[i]) * reach;
	return [place(0), place(1), place(2)];
}

/** The equal angle within half a turn of `target`, so no triangle spans the seam. */
function nearest(angle: number, target: number): number {
	return angle + Math.round((target - angle) / TURN) * TURN;
}

/** Octahedron with one corner at either pole. */
const COARSE_SPHERE: readonly Triangle[] = [1, -1].flatMap((y) =>
	[0, 1, 2, 3].map((quarter): Triangle => {
		const corner = (turn: number): Point => [
			Math.round(Math.cos((turn * TURN) / 4)),
			0,
			Math.round(Math.sin((turn * TURN) / 4))
		];
		const [a, b] = [corner(quarter), corner(quarter + 1)];
		return y > 0 ? [b, a, [0, y, 0]] : [a, b, [0, y, 0]];
	})
);

/** Icosahedron with every face divided into four. */
const FINE_SPHERE: readonly Triangle[] = icosahedron().flatMap(divide);

/** Icosahedron with corners at both poles and two staggered rings of five between them. */
function icosahedron(): Triangle[] {
	const [level, reach] = [1 / Math.sqrt(5), 2 / Math.sqrt(5)];
	const corner = (y: number, step: number): Point => [
		reach * Math.cos((step * TURN) / 10),
		y * level,
		reach * Math.sin((step * TURN) / 10)
	];
	return [0, 2, 4, 6, 8].flatMap((step): Triangle[] => {
		const [a, b] = [corner(1, step), corner(1, step + 2)];
		const [c, d] = [corner(-1, step + 1), corner(-1, step + 3)];
		return [
			[b, a, [0, 1, 0]],
			[a, b, c],
			[d, c, b],
			[c, d, [0, -1, 0]]
		];
	});
}

function divide([a, b, c]: Triangle): Triangle[] {
	const [ab, bc, ca] = [between(a, b), between(b, c), between(c, a)];
	return [
		[a, ab, ca],
		[ab, b, bc],
		[ca, bc, c],
		[ab, bc, ca]
	];
}

/** Middle of two corners on the unit sphere. */
function between(a: Point, b: Point): Point {
	const [x, y, z] = [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
	const length = Math.hypot(x, y, z);
	return [x / length, y / length, z / length];
}
