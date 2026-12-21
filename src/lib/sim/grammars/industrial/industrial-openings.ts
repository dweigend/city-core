/** Cuts local opening outlines into wall courses and splits opaque and clear infill. */

import type { Vec3 } from '../../ports.ts';
import { MaterialRole as Role } from '../facade/facade-types.ts';
import {
	sectionHeights,
	type WallCourse,
	type WallSection,
	wallVertex
} from './industrial-courses.ts';
import type { IndustrialMeta } from './industrial-mesh.ts';
import type { OpeningPlan } from './industrial-opening-plan.ts';
import {
	type HullStreams,
	INDUSTRIAL_PANE,
	opposite,
	SurfaceMeta,
	solidStrip,
	wallPanel
} from './industrial-surfaces.ts';

type BaySpan = readonly [left: number, right: number];

const CURVE_STEPS = [8, 4, 0] as const;
const ARCH_SPRING = 0.65;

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
	const sections = openingSections(course, plan, CURVE_STEPS[streams.lod]);
	for (let i = 1; i < sections.length; i++) {
		emitOpeningBand(streams, course, bay, [sections[i - 1], sections[i]], plan, meta, clear);
	}
	emitSill(streams, course, sections[0], plan.depth, [0, 1, 0]);
	emitSill(streams, course, sections[sections.length - 1], plan.depth, [0, -1, 0]);
}

function wallInfill(meta: IndustrialMeta, bottom: number): IndustrialMeta {
	return meta === SurfaceMeta.wall && bottom < 0.2 ? SurfaceMeta.spandrel : meta;
}

function openingSections(course: WallCourse, plan: OpeningPlan, steps: number): WallSection[] {
	const { bottom, top, shape, center, halfSpan } = plan;
	const heights = new Set(sectionHeights(course, bottom, top));
	if (shape !== 'rect') {
		const spring = shape === 'arch' ? bottom + (top - bottom) * ARCH_SPRING : bottom;
		heights.add(spring);
		for (let i = 1; i < steps; i++) heights.add(spring + ((top - spring) * i) / steps);
	}
	return [...heights]
		.sort((a, b) => a - b)
		.map((v) => {
			const progress = (v - bottom) / (top - bottom);
			const span = halfSpan * silhouette(shape, progress);
			return [center - span, center + span, v];
		});
}

function silhouette(shape: OpeningPlan['shape'], progress: number): number {
	if (shape === 'rect') return 1;
	if (shape === 'arch' && progress <= ARCH_SPRING) return 1;
	const ordinate =
		shape === 'round' ? 2 * progress - 1 : (progress - ARCH_SPRING) / (1 - ARCH_SPRING);
	return Math.sqrt(Math.max(0, 1 - ordinate * ordinate));
}

function emitOpeningBand(
	streams: HullStreams,
	course: WallCourse,
	[left, right]: BaySpan,
	[lower, upper]: readonly [WallSection, WallSection],
	plan: OpeningPlan,
	meta: IndustrialMeta,
	clear: boolean
): void {
	const [lowerLeft, lowerRight, bottom] = lower;
	const [upperLeft, upperRight, top] = upper;
	wallPanel(streams, course, [left, lowerLeft, bottom], [left, upperLeft, top], meta);
	wallPanel(streams, course, [lowerRight, right, bottom], [upperRight, right, top], meta);

	const solid = (u: number, v: number) => wallVertex(course, u, v);
	const pane = (u: number, v: number) =>
		wallVertex(course, u, v, plan.depth, [
			0.5 + (u - plan.center) / (2 * plan.halfSpan),
			(v - plan.bottom) / (plan.top - plan.bottom)
		]);
	const bottomLeft = pane(lowerLeft, bottom);
	const bottomRight = pane(lowerRight, bottom);
	const topLeft = pane(upperLeft, top);
	const topRight = pane(upperRight, top);
	const tangent: Vec3 = [course.outward[2], 0, -course.outward[0]];
	streams.opaque.quad(
		[solid(lowerLeft, bottom), bottomLeft, topLeft, solid(upperLeft, top)],
		tangent,
		SurfaceMeta.reveal
	);
	streams.opaque.quad(
		[solid(lowerRight, bottom), solid(upperRight, top), topRight, bottomRight],
		opposite(tangent),
		SurfaceMeta.reveal
	);
	const mesh = clear ? streams.glass : streams.opaque;
	mesh.quad([bottomLeft, bottomRight, topRight, topLeft], course.outward, paneMeta(plan));
}

function paneMeta(plan: OpeningPlan): IndustrialMeta {
	if (plan.fill === 'door') return [Role.door, plan.width, plan.height, INDUSTRIAL_PANE.door];
	if (plan.fill === 'louver') return SurfaceMeta.louver;
	let shape: number = INDUSTRIAL_PANE.rect;
	if (plan.shape === 'round') shape = INDUSTRIAL_PANE.round;
	else if (plan.shape === 'arch') shape = INDUSTRIAL_PANE.arch;
	return [Role.glass, plan.width, plan.height, shape];
}

function emitSill(
	streams: HullStreams,
	course: WallCourse,
	[left, right, v]: WallSection,
	depth: number,
	normal: Vec3
): void {
	if (right - left <= 1e-8) return;
	streams.opaque.quad(
		[
			wallVertex(course, left, v),
			wallVertex(course, right, v),
			wallVertex(course, right, v, depth),
			wallVertex(course, left, v, depth)
		],
		normal,
		SurfaceMeta.reveal
	);
}
