/** Opening-mounted loading canopies and solar blades. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { TierComponents } from './industrial-bands.ts';
import { type WallCourse, wallVertex } from './industrial-courses.ts';
import { INDUSTRIAL_DETAIL } from './industrial-detail.ts';
import { isGround, type OpeningPlan, paneHalfWidth, slantToV } from './industrial-opening-plan.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { section, UP_VECTOR } from './industrial-sections.ts';

const CANOPY_DEPTH = 0.18;
/** Distance of the tie-rod feet behind the canopy's front edge. */
const TIE_SETBACK = 0.2;

/** Fits loading canopies and ventilation blades to actual emitted openings. */
export function emitOpeningDetail(
	context: TierComponents,
	course: WallCourse,
	plan: OpeningPlan,
	params: IndustrialParams
): void {
	if (plan.fill === 'door' && isGround(course) && params.canopy) emitCanopy(context, course, plan);
	if (plan.fill === 'louver' && context.members.lod === 0) emitLouvers(context, course, plan);
}

function emitCanopy(
	{ members, occupancy, tier }: TierComponents,
	course: WallCourse,
	plan: OpeningPlan
): void {
	const y = course.bottom + plan.top * course.height + 0.2;
	const wall = section(tier, course.edge, y);
	// A twin portal on an even bay count shares one canopy centered on the edge.
	const twin = Math.abs(plan.center - 0.5) * course.bays < 0.75 && course.bays % 2 === 0;
	const center = twin ? 0.5 : plan.center;
	const span = plan.width + (twin ? wall.width / course.bays : 0);
	const width = Math.min(span + 0.72, wall.width * (2 * Math.min(center, 1 - center)) - 0.15);
	const anchorY = Math.min(y + 1.45, tier.volume.topY - 0.08);
	const reach = Math.min(2.6, width);
	const half = width / 2 / wall.width;
	const extent = { bottom: y - 0.1, top: Math.max(y + 0.1, anchorY + 0.06) };
	const lateral = [center - half, center + half] as const;
	const band = { ...extent, near: 0, far: reach + 0.1, span: lateral };
	if (width < span || !occupancy.claimBands(tier.volume.tierIndex, course.edge, [band])) return;
	const slab = [width, CANOPY_DEPTH] as const;
	members.box(wall.point(center), wall.point(center, reach), wall.tangent, slab, 'trim', 'slab');
	if (members.detail < INDUSTRIAL_DETAIL.fittings || anchorY < y + 0.25) return;
	const anchor = section(tier, course.edge, anchorY);
	const margin = Math.min(0.5, 0.08 / anchor.width);
	for (const sign of [-1, 1]) {
		const foot = wall
			.point(center, reach - TIE_SETBACK)
			.addScaledVector(wall.tangent, sign * width * 0.38);
		// The pier axes beside the portal bays are the nearest wall without glass.
		const pier = center + (sign * (twin ? 1 : 0.5)) / course.bays;
		const head = anchor.point(Math.min(1 - margin, Math.max(margin, pier)));
		members.box(foot.setY(y + CANOPY_DEPTH / 2), head, UP_VECTOR, [0.055, 0.055]);
	}
}

function emitLouvers(
	{ members, tier }: TierComponents,
	course: WallCourse,
	plan: OpeningPlan
): void {
	const blades = Math.min(12, Math.max(2, Math.ceil(plan.height / 0.32)));
	for (let i = 0; i < blades; i++) {
		const t = ((i + 0.5) / blades) * plan.height;
		const v = slantToV(plan.slant, t);
		const center = new Vector3(...wallVertex(course, plan.center, v, plan.depth * 0.7).position);
		const wall = section(tier, course.edge, center.y);
		const half = paneHalfWidth(plan, t) * 0.94;
		// The outer edge hangs lower, so the lit upper face shows from the street.
		const tilt = UP_VECTOR.clone().addScaledVector(wall.outward, -1.35);
		members.box(
			center.clone().addScaledVector(wall.tangent, -half),
			center.clone().addScaledVector(wall.tangent, half),
			tilt,
			[Math.min(0.23, plan.height / blades), 0.027],
			'roof',
			'slab'
		);
	}
}
