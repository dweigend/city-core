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

/** Samples the two jambs once, shared by the bands above and below this cut. */
export function paneSection(
	course: WallCourse,
	plan: OpeningPlan,
	cut: PaneCut,
	smooth?: GlassNormal
) {
	const [v, t, half] = cut;
	const ring = courseRing(course, v);
	const width = edgeWidth(ring, course.edge);
	const jamb = (side: -1 | 1) => {
		const along = plan.center * width + side * half;
		const face = along / Math.max(width, 1e-6);
		const u = recessFraction(ring, course.edge, along, plan.depth);
		const uv = [0.5 + (side * half) / plan.width, t / plan.height] as const;
		const glass = { ...wallVertex(course, u, v, plan.depth, uv), normal: smooth?.(u, v) };
		return { face, u, glass, solid: wallVertex(course, face, v) };
	};
	return { cut, v, left: jamb(-1), right: jamb(1) };
}

/** One horizontal section with its outer and recessed edges. */
export type PaneSection = ReturnType<typeof paneSection>;

/** Reveal normals belong to one band only. A fold can change the slope at a shared cut. */
export function revealBand(
	course: WallCourse,
	plan: OpeningPlan,
	lower: PaneSection,
	upper: PaneSection
) {
	const at = (v: number) => new Vector3(...wallVertex(course, plan.center, v).position);
	const up = at(upper.v).sub(at(lower.v)).normalize();
	const end = (section: PaneSection, side: -1 | 1) => {
		const { glass, solid } = side === -1 ? section.left : section.right;
		const normal = revealNormal(course, plan, section.cut, side, up);
		return { solid: { ...solid, normal }, pane: { ...glass, normal } };
	};
	return {
		lowerLeft: end(lower, -1),
		lowerRight: end(lower, 1),
		upperLeft: end(upper, -1),
		upperRight: end(upper, 1)
	};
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
