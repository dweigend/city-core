/** Cuts local opening outlines into wall courses and splits opaque and clear infill. */

import type { Vec3 } from '../../ports.ts';
import { MaterialRole as Role } from '../facade/facade-types.ts';
import { type WallCourse, wallVertex } from './industrial-courses.ts';
import { glassNormals } from './industrial-glass-normals.ts';
import type { IndustrialMeta } from './industrial-mesh.ts';
import { isGround, type OpeningPlan } from './industrial-opening-plan.ts';
import { type PaneSection, paneCuts, paneSection, revealBand } from './industrial-pane-geometry.ts';
import {
	type HullStreams,
	INDUSTRIAL_PANE,
	INDUSTRIAL_PANE_CODES,
	opposite,
	SurfaceMeta,
	solidStrip,
	wallPanel
} from './industrial-surfaces.ts';

interface BaySpan {
	readonly left: number;
	readonly right: number;
	/** One continuous wall between matching openings, mirrored across each bay boundary. */
	readonly joined: boolean;
}

/** Cuts per semicircle. Even counts retain both poles and the exact widest section. */
const NEAR_STEPS = 16;
const MID_STEPS = 6;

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
	const infill = clear && plan.fill === 'glass' ? streams.glass : streams.opaque;
	if (!bay.joined || bay.left === 0) {
		const surround = plan.fill === 'door' ? meta : wallInfill(meta, bottom);
		const end = bay.joined ? 1 : bay.right;
		solidStrip(streams, course, [bay.left, end, 0, bottom], surround);
		solidStrip(streams, course, [bay.left, end, top, 1], meta);
	}
	const smooth = glassNormals(course);
	const cuts = paneCuts(course, plan, streams.lod === 0 ? NEAR_STEPS : MID_STEPS);
	const material = paneMeta(plan);
	const first = paneSection(course, plan, cuts[0], smooth);
	let lower = first;
	for (let i = 1; i < cuts.length; i++) {
		const upper = paneSection(course, plan, cuts[i], smooth);
		emitSides(streams, course, bay, lower, upper, meta);
		emitReveals(streams, course, plan, lower, upper);
		const { left, right } = lower;
		const pane = [left.glass, right.glass, upper.right.glass, upper.left.glass] as const;
		infill.quad(pane, course.outward, material);
		lower = upper;
	}
	// A ground gate stands on the ground plane, which already closes its reveal.
	if (plan.fill !== 'door' || !isGround(course)) emitSill(streams, course, plan, first, [0, 1, 0]);
	emitSill(streams, course, plan, lower, [0, -1, 0]);
}

function wallInfill(meta: IndustrialMeta, bottom: number): IndustrialMeta {
	return meta === SurfaceMeta.wall && bottom < 0.2 ? SurfaceMeta.spandrel : meta;
}

function emitSides(
	streams: HullStreams,
	course: WallCourse,
	{ left, right, joined }: BaySpan,
	lower: PaneSection,
	upper: PaneSection,
	meta: IndustrialMeta
): void {
	const start = (face: number) => (joined && left > 0 ? 2 * left - face : left);
	wallPanel(
		streams,
		course,
		[start(lower.left.face), lower.left.face, lower.v],
		[start(upper.left.face), upper.left.face, upper.v],
		meta
	);
	if (joined && right < 1) return;
	wallPanel(
		streams,
		course,
		[lower.right.face, right, lower.v],
		[upper.right.face, right, upper.v],
		meta
	);
}

function emitReveals(
	streams: HullStreams,
	course: WallCourse,
	plan: OpeningPlan,
	lower: PaneSection,
	upper: PaneSection
): void {
	const { lowerLeft, lowerRight, upperLeft, upperRight } = revealBand(course, plan, lower, upper);
	const tangent: Vec3 = [course.outward[2], 0, -course.outward[0]];
	streams.opaque.quad(
		[lowerLeft.solid, lowerLeft.pane, upperLeft.pane, upperLeft.solid],
		tangent,
		SurfaceMeta.reveal
	);
	streams.opaque.quad(
		[lowerRight.solid, upperRight.solid, upperRight.pane, lowerRight.pane],
		opposite(tangent),
		SurfaceMeta.reveal
	);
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
	{ cut, left, right, v }: PaneSection,
	normal: Vec3
): void {
	if (cut[2] <= 1e-6) return;
	streams.opaque.quad(
		[
			left.solid,
			right.solid,
			wallVertex(course, right.u, v, plan.depth),
			wallVertex(course, left.u, v, plan.depth)
		],
		normal,
		SurfaceMeta.reveal
	);
}
