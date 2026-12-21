/** Opening-mounted solar blades and canopies, and railed maintenance catwalks. */

import { Vector3 } from 'three/src/math/Vector3.js';
import {
	bandCorners,
	bandSlab,
	claimRun,
	preferredLevels,
	type TierComponents
} from './industrial-bands.ts';
import { type WallCourse, wallVertex } from './industrial-courses.ts';
import type { IndustrialMembers } from './industrial-members.ts';
import { type OpeningPlan, paneHalfWidth, slantToV } from './industrial-opening-plan.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { runEnds, section, UP_VECTOR, type WallEdge } from './industrial-sections.ts';
import { bayCount, edgeWidth } from './industrial-topology.ts';

const LEVEL = { lower: 0, mid: 0.5, upper: 1 } as const;
const WALK_REACH = 1.24;
/** Deck stand-off that clears the deepest corner rib face, so no pier pierces the walkway. */
const WALK_BACK = 0.34;
/** Target spacing of railing posts and their smallest distance to a corner or end post. */
const POST_PITCH = 1.5;
const MIN_POST_GAP = 0.4;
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
	if (plan.fill === 'door' && params.canopy) emitCanopy(context, course, plan);
	if (plan.fill === 'louver' && context.members.lod === 0) emitLouvers(context, course, plan);
}

/** Adds gallery decks on a free storey band with brackets and near-view rails. */
export function emitCatwalk(
	context: TierComponents,
	{ catwalk, bayWidth }: Pick<IndustrialParams, 'catwalk' | 'bayWidth'>
): number | undefined {
	const { tier, members } = context;
	if (catwalk === 'off' || members.lod === 2) return;
	const band = claimRun(context, preferredLevels(tier, LEVEL[catwalk]), (y) => ({
		bottom: y - 1.15,
		top: y + 1.16,
		near: 0,
		far: WALK_REACH + 0.07
	}));
	if (!band) return;
	for (const edge of band.edges) {
		const wall = section(tier, edge, band.y);
		const connects = (neighbor: number) => band.edges.has(neighbor);
		bandSlab(members, wall, [WALK_BACK, WALK_REACH], [0.1, 0.46], connects, 'metal');
		const lowerY = Math.max(tier.volume.bottomY, band.y - 1.05);
		const lower = section(tier, edge, lowerY);
		for (const u of [0.26, 0.74]) {
			members.box(lower.point(u), wall.point(u, WALK_REACH - 0.1), wall.tangent, [0.085, 0.085]);
		}
		if (members.lod !== 0) continue;
		const bays = bayCount(edgeWidth(tier.reference, edge), bayWidth);
		emitRails(members, wall, connects);
		const perBay = Math.max(1, Math.round(wall.width / bays / POST_PITCH));
		emitRailPosts(members, wall, connects, bays * perBay);
	}
	return band.y;
}

/** Mitred handrail and knee rail around the run. */
function emitRails(
	members: IndustrialMembers,
	wall: WallEdge,
	connects: (edge: number) => boolean
): void {
	const rail = [WALK_REACH - 0.0925, WALK_REACH - 0.0275] as const;
	for (const rise of [0.62, 1.12]) {
		const y = wall.y + 0.1 + rise - 0.0325;
		const lower = bandCorners(wall, rail, 0.46, connects).map((point) => point.setY(y));
		const upper = lower.map((point) => point.clone().setY(y + 0.065));
		members.prism(lower, upper, rise > 1 ? 'accent' : 'metal');
	}
}

/** Posts at both ends of the edge run and on its bay axes; a shared mitre corner gets one post. */
function emitRailPosts(
	members: IndustrialMembers,
	wall: WallEdge,
	connects: (edge: number) => boolean,
	fields: number
): void {
	const [start, end] = runEnds(wall, WALK_REACH - 0.06, 0.46 + 0.0275, connects);
	const post = (point: Vector3, side: Vector3) => {
		const foot = point.clone().addScaledVector(UP_VECTOR, 0.1);
		members.box(foot, foot.clone().setY(wall.y + 1.1875), side, [0.055, 0.055]);
	};
	const previous = connects((wall.edge + wall.ring.length - 1) % wall.ring.length);
	post(start, previous ? start.clone().sub(wall.point(0)) : wall.tangent);
	if (!connects(wall.next)) post(end, wall.tangent);
	for (let i = 1; i < fields; i++) {
		const point = wall.point(i / fields, WALK_REACH - 0.06);
		const along = Math.min(
			point.clone().sub(start).dot(wall.tangent),
			end.clone().sub(point).dot(wall.tangent)
		);
		if (along > MIN_POST_GAP) post(point, wall.tangent);
	}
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
	if (members.lod !== 0 || anchorY < y + 0.25) return;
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
