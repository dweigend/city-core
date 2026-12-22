/** Railed maintenance galleries on a free storey band, bracketed from the pier axes. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import { mitreOffset } from '../../envelope/ring-mitre.ts';
import {
	bandCorners,
	bandSlab,
	claimRun,
	preferredLevels,
	runJoint,
	type TierComponents
} from './industrial-bands.ts';
import { INDUSTRIAL_DETAIL } from './industrial-detail.ts';
import type { IndustrialMembers } from './industrial-members.ts';
import type { IndustrialParams } from './industrial-params.ts';
import {
	atHeight,
	type RunJoint,
	runEnds,
	section,
	UP,
	type WallEdge
} from './industrial-sections.ts';
import { bayCount, edgeWidth, groupedBays, sampleTierRing } from './industrial-topology.ts';

const LEVEL = { lower: 0, mid: 0.5, upper: 1 } as const;
const REACH = 1.24;
/** Deck stand-off that clears the deepest corner rib face, so no pier pierces the walkway. */
const BACK = 0.34;
const DECK = 0.1;
/** Setback of the deck where its run stops at a blocked edge. */
const RUN_MARGIN = 0.46;
/** Target spacing of railing posts and their smallest distance to a corner or end post. */
const POST_PITCH = 1.5;
const MIN_POST_GAP = 0.4;
const POST = 0.055;
/** Drop of the bracket feet below the deck, and the narrowest field between two brackets. */
const BRACKET_DROP = 1.05;
const MIN_BRACKET_FIELD = 1.6;
const BRACKET = [0.085, 0.085] as const;

/** Adds gallery decks with brackets and near-view rails, and returns their elevation. */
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
		far: REACH + 0.07
	}));
	if (!band) return;
	const connects = (neighbor: number) => band.edges.has(neighbor);
	for (const edge of band.edges) {
		const wall = section(tier, edge, band.y);
		const joint = runJoint(context, wall, connects, [RUN_MARGIN, REACH]);
		const bays = bayCount(edgeWidth(tier.reference, edge), bayWidth);
		bandSlab(members, wall, [BACK, REACH], DECK, joint, 'metal');
		emitBrackets(context, wall, joint, groupedBays(bays, wall.width, MIN_BRACKET_FIELD));
		if (members.detail < INDUSTRIAL_DETAIL.fixtures) continue;
		const perBay = Math.max(1, Math.round(wall.width / bays / POST_PITCH));
		emitRails(members, wall, joint);
		emitRailPosts(members, wall, joint, bays * perBay);
	}
	return band.y;
}

/** Raking brackets on the pier axes between windows, on shared corners and at open ends. */
function emitBrackets(
	{ tier, members }: TierComponents,
	wall: WallEdge,
	joint: RunJoint,
	fields: number
): void {
	const footY = Math.max(tier.volume.bottomY, wall.y - BRACKET_DROP);
	const lower = section(tier, wall.edge, footY);
	const reach = REACH - 0.1;
	const bracket = (u: number) =>
		members.box(lower.point(u), wall.point(u, reach), wall.tangent, BRACKET);
	for (let i = 1; i < fields; i++) bracket(i / fields);
	const inset = BRACKET[0] / wall.width;
	const end = joint(wall.next);
	if (end !== 'mitre') bracket(1 - Math.min(0.45, end / wall.width) - inset);
	const start = joint((wall.edge + wall.ring.length - 1) % wall.ring.length);
	if (start !== 'mitre') {
		bracket(Math.min(0.45, start / wall.width) + inset);
		return;
	}
	const foot = atHeight(sampleTierRing(tier, footY)[wall.edge], footY);
	const head = atHeight(mitreOffset(wall.ring, wall.edge, reach), wall.y);
	members.box(foot, head, head.clone().sub(foot).cross(UP).normalize(), BRACKET);
}

/** Mitred handrail and knee rail around the run. */
function emitRails(members: IndustrialMembers, wall: WallEdge, joint: RunJoint): void {
	const rail = [REACH - 0.0925, REACH - 0.0275] as const;
	for (const rise of [0.62, 1.12]) {
		const y = wall.y + DECK + rise - 0.0325;
		const lower = bandCorners(wall, rail, joint).map((point) => point.setY(y));
		const upper = lower.map((point) => point.clone().setY(y + 0.065));
		members.prism(lower, upper, rise > 1 ? 'accent' : 'metal');
	}
}

/** Posts at both ends of the edge run and on its bay axes; a shared mitre corner gets one post. */
function emitRailPosts(
	members: IndustrialMembers,
	wall: WallEdge,
	joint: RunJoint,
	fields: number
): void {
	const inset: RunJoint = (neighbor) => {
		const setback = joint(neighbor);
		return setback === 'mitre' ? setback : setback + POST / 2;
	};
	const [start, end] = runEnds(wall, REACH - 0.06, inset);
	const post = (point: Vector3, side: Vector3) => {
		const foot = point.clone().addScaledVector(UP, DECK);
		members.box(foot, foot.clone().setY(wall.y + 1.1875), side, [POST, POST]);
	};
	const previous = joint((wall.edge + wall.ring.length - 1) % wall.ring.length) === 'mitre';
	post(start, previous ? start.clone().sub(wall.point(0)) : wall.tangent);
	if (joint(wall.next) !== 'mitre') post(end, wall.tangent);
	for (let i = 1; i < fields; i++) {
		const point = wall.point(i / fields, REACH - 0.06);
		const along = Math.min(
			point.clone().sub(start).dot(wall.tangent),
			end.clone().sub(point).dot(wall.tangent)
		);
		if (along > MIN_POST_GAP) post(point, wall.tangent);
	}
}
