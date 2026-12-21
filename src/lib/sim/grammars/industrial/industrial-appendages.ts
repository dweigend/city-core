/** Opening-mounted solar blades and canopies, and open-run maintenance catwalks. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { bandSlab, claimRun, preferredLevels, type TierComponents } from './industrial-bands.ts';
import { type WallCourse, wallVertex } from './industrial-courses.ts';
import type { OpeningPlan } from './industrial-opening-plan.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { runEnds, section, UP_VECTOR } from './industrial-sections.ts';

import { ARCH_SPRING } from './industrial-surfaces.ts';

const LEVEL = { lower: 0, mid: 0.5, upper: 1 } as const;
const WALK_REACH = 1.24;

/** Fits loading canopies and ventilation blades to actual emitted openings. */
export function emitOpeningDetail(
	context: TierComponents,
	course: WallCourse,
	plan: OpeningPlan,
	params: IndustrialParams
): void {
	if (plan.fill === 'door' && params.canopy) emitCanopy(context, course, plan);
	if (plan.fill === 'louver' && context.members.lod === 0) emitLouvers(context, course, plan);
}

/** Adds gallery decks on a free storey band with brackets and near-view rails. */
export function emitCatwalk(
	context: TierComponents,
	level: IndustrialParams['catwalk']
): number | undefined {
	const { tier, members } = context;
	if (level === 'off' || members.lod === 2) return;
	const band = claimRun(context, preferredLevels(tier, LEVEL[level]), (y) => ({
		bottom: y - 1.15,
		top: y + 1.16,
		near: 0,
		far: WALK_REACH + 0.07
	}));
	if (!band) return;
	for (const edge of band.edges) {
		const wall = section(tier, edge, band.y);
		const connects = (neighbor: number) => band.edges.has(neighbor);
		bandSlab(members, wall, [0.01, WALK_REACH], [0.1, 0.46], connects, 'metal');
		const lowerY = Math.max(tier.volume.bottomY, band.y - 1.05);
		const lower = section(tier, edge, lowerY);
		for (const u of [0.26, 0.74]) {
			members.box(lower.point(u), wall.point(u, WALK_REACH - 0.1), wall.tangent, [0.085, 0.085]);
		}
		if (members.lod === 0) emitRails(context, wall, connects);
	}
	return band.y;
}

function emitRails(
	{ members }: TierComponents,
	wall: ReturnType<typeof section>,
	connects: (edge: number) => boolean
): void {
	const [start, end] = runEnds(wall, WALK_REACH - 0.06, 0.46, connects);
	for (const point of [start, end]) {
		members.box(
			point,
			point.clone().addScaledVector(UP_VECTOR, 1.12),
			wall.tangent,
			[0.055, 0.055]
		);
	}
	for (const rise of [0.62, 1.12]) {
		members.box(
			start.clone().addScaledVector(UP_VECTOR, rise),
			end.clone().addScaledVector(UP_VECTOR, rise),
			UP_VECTOR,
			[0.065, 0.065],
			rise > 1 ? 'accent' : 'metal'
		);
	}
}

function emitCanopy(
	{ members, occupancy, tier }: TierComponents,
	course: WallCourse,
	plan: OpeningPlan
): void {
	const y = course.bottom + plan.top * course.height + 0.2;
	const wall = section(tier, course.edge, y);
	const width = Math.min(
		plan.width + 0.72,
		wall.width * (2 * Math.min(plan.center, 1 - plan.center)) - 0.15
	);
	const anchorY = Math.min(y + 1.45, tier.volume.topY - 0.08);
	const reach = Math.min(2.6, width);
	if (
		width < plan.width ||
		!occupancy.claimBands(tier.volume.tierIndex, course.edge, [
			{
				bottom: y - 0.1,
				top: Math.max(y + 0.1, anchorY + 0.06),
				near: 0,
				far: reach + 0.1
			}
		])
	)
		return;
	const head = wall.point(plan.center);
	const tip = wall.point(plan.center, reach);
	members.box(head, tip, wall.tangent, [width, 0.18], 'trim', 'slab');
	if (members.lod !== 0 || anchorY < y + 0.25) return;
	const anchor = section(tier, course.edge, anchorY).point(plan.center);
	for (const sign of [-1, 1]) {
		const shift = sign * width * 0.38;
		members.box(
			tip.clone().addScaledVector(wall.tangent, shift),
			anchor.clone().addScaledVector(wall.tangent, shift),
			UP_VECTOR,
			[0.055, 0.055]
		);
	}
}

function emitLouvers(
	{ members, tier }: TierComponents,
	course: WallCourse,
	plan: OpeningPlan
): void {
	const blades = Math.min(12, Math.max(2, Math.ceil(plan.height / 0.32)));
	for (let i = 0; i < blades; i++) {
		const progress = (i + 0.5) / blades;
		const v = plan.bottom + (plan.top - plan.bottom) * progress;
		const center = new Vector3(...wallVertex(course, plan.center, v, plan.depth * 0.7).position);
		const wall = section(tier, course.edge, center.y);
		const ordinate =
			plan.shape === 'round'
				? 2 * progress - 1
				: Math.max(0, (progress - ARCH_SPRING) / (1 - ARCH_SPRING));
		const span = plan.shape === 'rect' ? 1 : Math.sqrt(1 - ordinate * ordinate);
		const half = span * plan.halfSpan * wall.width * 0.94;
		const tilt = UP_VECTOR.clone().addScaledVector(wall.outward, 1.35);
		members.box(
			center.clone().addScaledVector(wall.tangent, -half),
			center.clone().addScaledVector(wall.tangent, half),
			tilt,
			[Math.min(0.23, plan.height / blades), 0.027],
			'metal',
			'slab'
		);
	}
}
