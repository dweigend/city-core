/** Cuts local opening outlines into wall courses and splits opaque and clear infill. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { Vec3 } from '../../ports.ts';
import { MaterialRole as Role } from '../facade/facade-types.ts';
import { courseRing, sectionHeights, type WallCourse, wallVertex } from './industrial-courses.ts';
import { insetCorner } from './industrial-inset.ts';
import type { IndustrialMeta } from './industrial-mesh.ts';
import { type OpeningPlan, paneHalfWidth, slantAt, slantToV } from './industrial-opening-plan.ts';
import {
	type HullStreams,
	INDUSTRIAL_PANE,
	INDUSTRIAL_PANE_CODES,
	opposite,
	SurfaceMeta,
	solidStrip,
	wallPanel
} from './industrial-surfaces.ts';

type BaySpan = readonly [left: number, right: number];
/** One horizontal cut of a pane: course fraction, metric slant and metric half-width. */
type PaneCut = readonly [v: number, t: number, half: number];

const CURVE_STEPS = [16, 10, 6] as const;

/** Emits a cutout, its reveal and either opaque infill or a pane in the glass stream. */
export function emitOpening(
	streams: HullStreams,
	course: WallCourse,
	bay: BaySpan,
	plan: OpeningPlan,
	meta: IndustrialMeta,
	clear: boolean
): void {
	const { bottom, top } = plan;
	const surround = plan.fill === 'door' ? meta : wallInfill(meta, bottom);
	solidStrip(streams, course, [bay[0], bay[1], 0, bottom], surround);
	solidStrip(streams, course, [bay[0], bay[1], top, 1], meta);
	const cuts = paneCuts(course, plan, CURVE_STEPS[streams.lod]);
	for (let i = 1; i < cuts.length; i++) {
		emitOpeningBand(streams, course, bay, [cuts[i - 1], cuts[i]], plan, meta, clear);
	}
	// A gate stands on the ground plane, which already closes its reveal.
	if (plan.fill !== 'door') emitSill(streams, course, plan, cuts[0], [0, 1, 0]);
	emitSill(streams, course, plan, cuts[cuts.length - 1], [0, -1, 0]);
}

function wallInfill(meta: IndustrialMeta, bottom: number): IndustrialMeta {
	return meta === SurfaceMeta.wall && bottom < 0.2 ? SurfaceMeta.spandrel : meta;
}

/** Cuts at every fold plus angle-uniform cuts around round and arched heads. */
function paneCuts(course: WallCourse, plan: OpeningPlan, steps: number): PaneCut[] {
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

function emitOpeningBand(
	streams: HullStreams,
	course: WallCourse,
	[left, right]: BaySpan,
	band: readonly [PaneCut, PaneCut],
	plan: OpeningPlan,
	meta: IndustrialMeta,
	clear: boolean
): void {
	const [lower, upper] = band;
	const { face, solid, pane, glass } = bandVertices(course, plan, band);
	wallPanel(
		streams,
		course,
		[left, face(lower, -1), lower[0]],
		[left, face(upper, -1), upper[0]],
		meta
	);
	wallPanel(
		streams,
		course,
		[face(lower, 1), right, lower[0]],
		[face(upper, 1), right, upper[0]],
		meta
	);
	const tangent: Vec3 = [course.outward[2], 0, -course.outward[0]];
	streams.opaque.quad(
		[solid(lower, -1), pane(lower, -1), pane(upper, -1), solid(upper, -1)],
		tangent,
		SurfaceMeta.reveal
	);
	streams.opaque.quad(
		[solid(lower, 1), solid(upper, 1), pane(upper, 1), pane(lower, 1)],
		opposite(tangent),
		SurfaceMeta.reveal
	);
	const mesh = clear ? streams.glass : streams.opaque;
	mesh.quad(
		[glass(lower, -1), glass(lower, 1), glass(upper, 1), glass(upper, -1)],
		course.outward,
		paneMeta(plan)
	);
}

/** Face and recessed vertices of one band; panes carry metric (s, t) normalized by their size. */
function bandVertices(
	course: WallCourse,
	plan: OpeningPlan,
	[lower, upper]: readonly [PaneCut, PaneCut]
) {
	const up = slope(course, plan, lower, upper);
	const face = (cut: PaneCut, side: -1 | 1) => cutU(course, plan, cut, side, 0);
	const glass = (cut: PaneCut, side: -1 | 1) =>
		wallVertex(course, cutU(course, plan, cut, side, plan.depth), cut[0], plan.depth, [
			0.5 + (side * cut[2]) / plan.width,
			cut[1] / plan.height
		]);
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
function cutU(
	course: WallCourse,
	plan: OpeningPlan,
	[v, , half]: PaneCut,
	side: -1 | 1,
	depth: number
): number {
	const ring = courseRing(course, v);
	const next = (course.edge + 1) % ring.length;
	const start = depth ? insetCorner(ring, course.edge, depth) : ring[course.edge];
	const end = depth ? insetCorner(ring, next, depth) : ring[next];
	const width = Math.hypot(end[0] - start[0], end[1] - start[1]);
	return plan.center + (side * half) / Math.max(width, 1e-6);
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

function paneMeta(plan: OpeningPlan): IndustrialMeta {
	if (plan.fill === 'door') return [Role.door, plan.width, plan.height, INDUSTRIAL_PANE.door];
	if (plan.fill === 'louver') return SurfaceMeta.louver;
	let shape: number = INDUSTRIAL_PANE.rect;
	if (plan.shape === 'round') shape = INDUSTRIAL_PANE.round;
	else if (plan.shape === 'arch') shape = INDUSTRIAL_PANE.arch;
	return [Role.glass, plan.width, plan.height, shape + plan.room * INDUSTRIAL_PANE_CODES];
}

function emitSill(
	streams: HullStreams,
	course: WallCourse,
	plan: OpeningPlan,
	cut: PaneCut,
	normal: Vec3
): void {
	if (cut[2] <= 1e-6) return;
	const v = cut[0];
	const [left, right] = [cutU(course, plan, cut, -1, 0), cutU(course, plan, cut, 1, 0)];
	const [innerLeft, innerRight] = [
		cutU(course, plan, cut, -1, plan.depth),
		cutU(course, plan, cut, 1, plan.depth)
	];
	streams.opaque.quad(
		[
			wallVertex(course, left, v),
			wallVertex(course, right, v),
			wallVertex(course, innerRight, v, plan.depth),
			wallVertex(course, innerLeft, v, plan.depth)
		],
		normal,
		SurfaceMeta.reveal
	);
}
