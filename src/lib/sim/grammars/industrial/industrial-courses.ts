/** Metric wall courses and normalized cell coordinates across tier profile stations. */

import { edgeNormal } from '../../envelope/ring-mitre.ts';
import type { Vec2, Vec3 } from '../../ports.ts';
import { insetCorner } from './industrial-inset.ts';
import type { IndustrialVertex } from './industrial-mesh.ts';
import { edgeWidth, sampleTierRing, slantTravel, type TierLattice } from './industrial-topology.ts';

/** One storey on one wall edge, including its folds in normalized height. */
export interface WallCourse {
	readonly tier: TierLattice;
	readonly edge: number;
	readonly storey: number;
	readonly bays: number;
	readonly bottom: number;
	readonly top: number;
	readonly height: number;
	readonly outward: Vec3;
	readonly folds: readonly number[];
}

/** One horizontal section of a wall panel or cutout in edge and storey fractions. */
export type WallSection = readonly [left: number, right: number, v: number];

/** Builds a storey frame aligned to its original tier and profile. */
export function wallCourse(
	tier: TierLattice,
	edge: number,
	storey: number,
	bays: number
): WallCourse {
	const bottom = tier.storeys[storey];
	const top = tier.storeys[storey + 1];
	const [x, z] = edgeNormal(tier.reference, edge);
	const folds = tier.profile
		.filter(({ y }) => y > bottom && y < top)
		.map(({ y }) => (y - bottom) / (top - bottom));
	return {
		tier,
		edge,
		storey,
		bays,
		bottom,
		top,
		folds,
		height: top - bottom,
		outward: [x, 0, z]
	};
}

/** Samples one section ring without crossing a profile fold. */
export function courseRing(course: WallCourse, v: number): readonly Vec2[] {
	return sampleTierRing(course.tier, course.bottom + course.height * v);
}

/** Metric cladding coordinates: meters from the wall's centerline and up its slope. */
export function wallUv(tier: TierLattice, edge: number, u: number, y: number): Vec2 {
	const width = edgeWidth(sampleTierRing(tier, y), edge);
	return [(u - 0.5) * width, slantTravel(tier, edge, y)];
}

/** Evaluates one local course coordinate, optionally recessed along the ring mitres. */
export function wallVertex(
	course: WallCourse,
	u: number,
	v: number,
	depth = 0,
	uv: Vec2 = wallUv(course.tier, course.edge, u, course.bottom + course.height * v)
): IndustrialVertex {
	const ring = courseRing(course, v);
	const next = (course.edge + 1) % ring.length;
	const left = depth ? insetCorner(ring, course.edge, depth) : ring[course.edge];
	const right = depth ? insetCorner(ring, next, depth) : ring[next];
	return {
		position: [
			left[0] + (right[0] - left[0]) * u,
			course.bottom + course.height * v,
			left[1] + (right[1] - left[1]) * u
		],
		uv
	};
}

/** Intersects an elevation interval with the course's piecewise planar profile. */
export function sectionHeights(course: WallCourse, bottom: number, top: number): readonly number[] {
	return [bottom, ...course.folds.filter((v) => v > bottom && v < top), top];
}
