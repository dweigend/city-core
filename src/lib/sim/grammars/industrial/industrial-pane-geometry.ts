/** Metric outlines of recessed panes: horizontal cuts, face and recess vertices, reveal normals. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { Vec3 } from '../../ports.ts';
import { courseRing, sectionHeights, type WallCourse, wallVertex } from './industrial-courses.ts';
import type { GlassNormal } from './industrial-glass-normals.ts';
import { type OpeningPlan, paneHalfWidth, slantAt, slantToV } from './industrial-opening-plan.ts';
import { recessFraction } from './industrial-recess.ts';
import { edgeWidth } from './industrial-topology.ts';

/** One horizontal cut of a pane: course fraction, metric slant and metric half-width. */
export type PaneCut = readonly [v: number, t: number, half: number];

/** Cuts at every fold plus angle-uniform cuts around round and arched heads. */
export function paneCuts(course: WallCourse, plan: OpeningPlan, steps: number): PaneCut[] {
	const slants = new Set(
		sectionHeights(course, plan.bottom, plan.top).map((v) => slantAt(plan.slant, v))
	);
	const radius = plan.width / 2;
	if (plan.shape === 'round') {
		for (let i = 1; i < steps; i++) slants.add(radius * (1 - Math.cos((i * Math.PI) / steps)));
	} else if (plan.shape === 'arch') {
		const spring = plan.height - radius;
		const quarter = Math.ceil(steps / 2);
		for (let i = 0; i < quarter; i++)
			slants.add(spring + radius * Math.sin((i * Math.PI) / 2 / quarter));
	}
	return [...slants]
		.sort((a, b) => a - b)
		.map((t) => [slantToV(plan.slant, t), t, paneHalfWidth(plan, t)] as const);
}

/**
 * Face and recessed vertices of one band. Panes carry metric (s, t) normalized by their size and,
 * on curved walls, the `smooth` normal that lets highlights glide over facet folds.
 */
export function bandVertices(
	course: WallCourse,
	plan: OpeningPlan,
	[lower, upper]: readonly [PaneCut, PaneCut],
	smooth?: GlassNormal
) {
	const up = slope(course, plan, lower, upper);
	const face = (cut: PaneCut, side: -1 | 1) => cutFraction(course, plan, cut, side, 0);
	const glass = (cut: PaneCut, side: -1 | 1) => {
		const u = cutFraction(course, plan, cut, side, plan.depth);
		const uv = [0.5 + (side * cut[2]) / plan.width, cut[1] / plan.height] as const;
		return { ...wallVertex(course, u, cut[0], plan.depth, uv), normal: smooth?.(u, cut[0]) };
	};
	const solid = (cut: PaneCut, side: -1 | 1) => ({
		...wallVertex(course, face(cut, side), cut[0]),
		normal: revealNormal(course, plan, cut, side, up)
	});
	const pane = (cut: PaneCut, side: -1 | 1) => ({
		...glass(cut, side),
		normal: revealNormal(course, plan, cut, side, up)
	});
	return { face, solid, pane, glass };
}

/** Edge fraction of a cut side, so its metric half-width holds on the face or recessed ring. */
export function cutFraction(
	course: WallCourse,
	plan: OpeningPlan,
	[v, , half]: PaneCut,
	side: -1 | 1,
	depth: number
): number {
	const ring = courseRing(course, v);
	const along = plan.center * edgeWidth(ring, course.edge) + side * half;
	return recessFraction(ring, course.edge, along, depth);
}

/** In-plane direction of increasing slant across one band of the pane. */
function slope(course: WallCourse, plan: OpeningPlan, lower: PaneCut, upper: PaneCut): Vector3 {
	const at = (v: number) => new Vector3(...wallVertex(course, plan.center, v).position);
	return at(upper[0]).sub(at(lower[0])).normalize();
}

/** Smooth reveal normal pointing from the cut edge toward the pane's circle or jamb center. */
function revealNormal(
	course: WallCourse,
	plan: OpeningPlan,
	[, t, half]: PaneCut,
	side: -1 | 1,
	up: Vector3
): Vec3 {
	const radius = plan.width / 2;
	const center = plan.shape === 'round' ? radius : plan.height - radius;
	const curved = plan.shape === 'round' || (plan.shape === 'arch' && t > center);
	const across = curved ? -side * half : -side * radius;
	const rise = curved ? center - t : 0;
	const [x, , z] = course.outward;
	const normal = new Vector3(z, 0, -x).multiplyScalar(across).addScaledVector(up, rise).normalize();
	return [normal.x, normal.y, normal.z];
}
