/**
 * Shared ecological organs that grow out of a wall: troughs, planters, gullies, posts and courses.
 *
 * All of them are closed solids. `back` lies on or behind the wall that carries the organ, so
 * nothing floats; troughs and planters follow the contour given by `front`.
 */

import { MaterialRole } from '../../facade/facade-types.ts';
import { at, type Point, type Profile } from './eco-curve.ts';
import type { OrganicSurface } from './eco-surface.ts';

export {
	buildHabitatPlanter,
	buildIntegralTrough,
	buildMound,
	type HabitatPlanterSpec,
	moundSection,
	type TroughSpec
} from './eco-planter.ts';

/** Rainwater pipe with a hopper at its head and brackets at every storey, in meters. */
export interface RainGullySpec {
	readonly x: number;
	readonly y0: number;
	readonly y1: number;
	/** Axis of the pipe and the wall plane that carries it. */
	readonly z: number;
	readonly wallZ: number;
	/** Heights of the brackets. */
	readonly brackets: readonly number[];
}

/** Straight bundled poles between a stone shoe and a load, in meters. */
export interface BundledPostSpec {
	readonly foot: Point;
	readonly head: Point;
	/** Radius of the whole bundle. */
	readonly radius: number;
	/** Poles at LOD 0; coarser levels draw one of equal girth. */
	readonly poles: number;
}

/** String course, coping or curb with a drip edge, in meters. */
export interface EdgeCourseSpec {
	readonly columns: readonly number[];
	readonly front: Profile;
	readonly back: number;
	readonly y0: number;
	readonly y1: number;
	readonly role?: MaterialRole;
}

/** Fall of a course toward its drip edge. */
const WEATHERING = 0.04;
/** Sides of round members at LOD 0, 1 and 2. */
export const MEMBER_SIDES = [8, 5, 3] as const;
const PIPE_RADIUS = 0.06;

/** Builds a rainwater pipe that hangs on brackets and collects from an open hopper. */
export function buildRainGully(surface: OrganicSurface, spec: RainGullySpec): void {
	const { x, y0, y1, z, wallZ, brackets } = spec;
	const sides = MEMBER_SIDES[surface.lod];
	const neck = y1 - 0.4;
	surface.paint(0.4, 0.15, 0.9);
	surface.tube(
		MaterialRole.metal,
		[
			[x, y0, z],
			[x, neck, z]
		],
		PIPE_RADIUS,
		sides
	);
	const hopper = (t: number) => PIPE_RADIUS * (1 + 1.6 * t);
	surface.tube(
		MaterialRole.metal,
		[
			[x, neck - 0.02, z],
			[x, y1, z]
		],
		hopper,
		sides
	);
	if (surface.lod === 2) return;
	for (const y of brackets) {
		const extent = { x0: x - 0.03, x1: x + 0.03, y0: y - 0.03, y1: y + 0.03 };
		surface.wallBox(MaterialRole.metal, { ...extent, z0: wallZ, z1: z });
	}
}

/** Builds straight poles that lean together from a shoe to their load, tied at the thirds. */
export function buildBundledPost(surface: OrganicSurface, spec: BundledPostSpec): void {
	const { foot, head, radius, poles } = spec;
	const sides = MEMBER_SIDES[surface.lod];
	const along = (t: number): Point => [
		foot[0] + (head[0] - foot[0]) * t,
		foot[1] + (head[1] - foot[1]) * t,
		foot[2] + (head[2] - foot[2]) * t
	];
	surface.paint(0.5, 0.1, 0.9);
	const isBundle = surface.lod === 0 && poles > 1;
	const pole = isBundle ? radius / (1 + 1 / Math.sin(Math.PI / Math.max(poles, 2))) : radius;
	const count = isBundle ? poles : 1;
	for (let i = 0; i < count; i++) {
		const angle = (i / count) * Math.PI * 2;
		const spread = isBundle ? radius - pole : 0;
		const [dx, dz] = [Math.cos(angle) * spread, Math.sin(angle) * spread];
		const path = [foot, head].map(([x, y, z]): Point => [x + dx, y, z + dz]);
		surface.tube(MaterialRole.timber, path, pole, isBundle ? 6 : sides);
	}
	if (surface.lod === 2) return;
	surface.tube(
		MaterialRole.plinth,
		[along(0), along(0.06)],
		(t) => radius * (1.7 - 0.5 * t),
		sides
	);
	if (!isBundle) return;
	for (const t of [1 / 3, 2 / 3]) {
		surface.tube(MaterialRole.metal, [along(t - 0.01), along(t + 0.01)], radius * 1.06, sides);
	}
}

/** Builds a course whose top falls outward to a drip edge. */
export function buildEdgeCourse(surface: OrganicSurface, spec: EdgeCourseSpec): void {
	const { columns, front, back, y0, y1, role = MaterialRole.trim } = spec;
	const fall = Math.min(WEATHERING, (y1 - y0) / 3);
	surface.paint(0.5, 0.1, 0.95);
	surface.sweep(role, columns, (x) => [
		[back, y0 + fall],
		[Math.max(back + 0.01, at(front, x) - 0.05), y0 + fall],
		[at(front, x) - 0.03, y0],
		[at(front, x), y0],
		[at(front, x), y1 - fall],
		[back, y1]
	]);
}
