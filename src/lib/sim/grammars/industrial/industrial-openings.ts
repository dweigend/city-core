/** Cuts local opening outlines into wall courses and splits opaque and clear infill. */

import type { Vec3 } from '../../ports.ts';
import { MaterialRole as Role } from '../facade/facade-types.ts';
import { type WallCourse, wallVertex } from './industrial-courses.ts';
import { glassNormals } from './industrial-glass-normals.ts';
import type { IndustrialMeta } from './industrial-mesh.ts';
import { isGround, type OpeningPlan } from './industrial-opening-plan.ts';
import { bandVertices, cutFraction, type PaneCut, paneCuts } from './industrial-pane-geometry.ts';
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
	const infill = clear ? streams.glass : streams.opaque;
	const surround = plan.fill === 'door' ? meta : wallInfill(meta, bottom);
	solidStrip(streams, course, [bay[0], bay[1], 0, bottom], surround);
	solidStrip(streams, course, [bay[0], bay[1], top, 1], meta);
	const smooth = glassNormals(course);
	const cuts = paneCuts(course, plan, CURVE_STEPS[streams.lod]);
	for (let i = 1; i < cuts.length; i++) {
		const [lower, upper] = [cuts[i - 1], cuts[i]];
		const vertices = bandVertices(course, plan, [lower, upper], smooth);
		emitOpeningBand(streams, course, bay, [lower, upper], vertices, meta);
		const { glass } = vertices;
		const pane = [glass(lower, -1), glass(lower, 1), glass(upper, 1), glass(upper, -1)] as const;
		infill.quad(pane, course.outward, paneMeta(plan));
	}
	// A ground gate stands on the ground plane, which already closes its reveal.
	if (plan.fill !== 'door' || !isGround(course))
		emitSill(streams, course, plan, cuts[0], [0, 1, 0]);
	emitSill(streams, course, plan, cuts[cuts.length - 1], [0, -1, 0]);
}

function wallInfill(meta: IndustrialMeta, bottom: number): IndustrialMeta {
	return meta === SurfaceMeta.wall && bottom < 0.2 ? SurfaceMeta.spandrel : meta;
}

/** Wall on both sides of one pane band and the reveals between wall and pane. */
function emitOpeningBand(
	streams: HullStreams,
	course: WallCourse,
	[left, right]: BaySpan,
	[lower, upper]: readonly [PaneCut, PaneCut],
	{ face, solid, pane }: ReturnType<typeof bandVertices>,
	meta: IndustrialMeta
): void {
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
	const [left, right] = [
		cutFraction(course, plan, cut, -1, 0),
		cutFraction(course, plan, cut, 1, 0)
	];
	const [innerLeft, innerRight] = [
		cutFraction(course, plan, cut, -1, plan.depth),
		cutFraction(course, plan, cut, 1, plan.depth)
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
