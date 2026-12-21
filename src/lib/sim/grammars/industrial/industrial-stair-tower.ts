/** Bakes an open stair tower: switchback flights with landings between four corner posts. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import type { IndustrialMembers } from './industrial-members.ts';
import type { WallEdge } from './industrial-sections.ts';

/** Footprint and served elevations of one stair tower in meters. */
export interface StairSite {
	readonly wall: WallEdge;
	/** Center of the footprint on the ground. */
	readonly center: Vector3;
	/** Half extents along and across the wall. */
	readonly half: number;
	readonly depth: number;
	readonly top: number;
	/** Bridge elevations in ascending order. */
	readonly levels: readonly number[];
}

/** Position in the tower: along the wall, away from the wall, and world elevation. */
type TowerFrame = (across: number, out: number, y: number) => Vector3;

/** Post axes and landing length derived from one site. */
interface TowerPlan {
	readonly at: TowerFrame;
	readonly side: Vector3;
	readonly outward: Vector3;
	readonly width: number;
	readonly reach: number;
	readonly landing: number;
}

/** One flight between two landings on the left (-1) or right (1) lane. */
interface Flight {
	readonly lane: -1 | 1;
	readonly bottom: number;
	readonly top: number;
}

/** Headroom above the highest landing. */
export const STAIR_HEADROOM = 2.55;
/** Thickness shared by landings and docking bridges, centered on the storey elevation. */
export const LANDING_DEPTH = 0.14;
const POST = 0.16;
const POST_SETBACK = 0.1;
const LANDING_LENGTH = 0.68;
/** Tallest pair of flights. Higher storeys repeat the switchback. */
const MAX_PAIR_RISE = 4.4;
const RISER = 0.19;
const TREAD_DEPTH = 0.045;
const LANE_GAP = 0.14;
const STRINGER = [0.06, 0.24] as const;
const RAIL = [0.06, 0.06] as const;
const RAIL_HEIGHT = 0.95;

/** Distance from the tower center to the edge of its docking landing. */
export function stairReach(depth: number): number {
	return depth - POST_SETBACK;
}

/** Emits posts, roof and flights; every served level ends on a landing on the wall side. */
export function emitStairTower(members: IndustrialMembers, site: StairSite): void {
	const { center, wall, half, depth, top } = site;
	const at: TowerFrame = (across, out, y) =>
		center.clone().addScaledVector(wall.tangent, across).addScaledVector(wall.outward, out).setY(y);
	const [width, reach] = [half - POST_SETBACK, stairReach(depth)];
	const landing = Math.min(LANDING_LENGTH, reach * 0.45);
	const plan = { at, side: wall.tangent, outward: wall.outward, width, reach, landing };
	for (const across of [-width, width]) {
		for (const out of [-reach, reach]) {
			members.box(at(across, out, center.y), at(across, out, top), plan.side, [POST, POST]);
		}
	}
	members.box(
		at(0, 0, top),
		at(0, 0, top + 0.17),
		plan.side,
		[2 * half, 2 * depth],
		'roof',
		'slab'
	);
	const stops = [center.y, ...site.levels];
	for (let i = 1; i < stops.length; i++) emitSwitchback(members, plan, stops[i - 1], stops[i]);
}

/** Pairs of opposed flights from one served level to the next. */
function emitSwitchback(
	members: IndustrialMembers,
	plan: TowerPlan,
	bottom: number,
	top: number
): void {
	const flights = 2 * Math.max(1, Math.ceil((top - bottom) / MAX_PAIR_RISE - 1e-6));
	const rise = (top - bottom) / flights;
	for (let i = 0; i < flights; i++) {
		const lane = i % 2 ? 1 : -1;
		const flight = { lane, bottom: bottom + i * rise, top: bottom + (i + 1) * rise } as const;
		emitFlight(members, plan, flight);
		emitLanding(members, plan, lane === 1 ? -1 : 1, flight.top);
	}
}

/** The left lane climbs away from the wall and the right lane returns to it. */
function emitFlight(members: IndustrialMembers, plan: TowerPlan, flight: Flight): void {
	const { at, side, width, reach, landing } = plan;
	const { lane, bottom, top } = flight;
	const lift = LANDING_DEPTH / 2;
	const tread = width - LANE_GAP;
	const run = reach - landing;
	const climb = (share: number, across = 0) =>
		at((lane * width) / 2 + across, -lane * run * (2 * share - 1), bottom + (top - bottom) * share);
	if (members.lod !== 0) {
		members.box(climb(0), climb(1), side, [tread, LANDING_DEPTH], 'trim', 'slab');
		return;
	}
	const risers = Math.max(2, Math.round((top - bottom) / RISER));
	for (let i = 1; i < risers; i++) {
		const y = bottom + ((top - bottom) * i) / risers + lift - TREAD_DEPTH / 2;
		const [from, to] = [climb((i - 1) / (risers - 1)).setY(y), climb(i / (risers - 1)).setY(y)];
		members.box(from, to, side, [tread, TREAD_DEPTH], 'trim', 'slab');
	}
	for (const edge of [-1, 1]) {
		const across = (edge * (tread + STRINGER[0])) / 2;
		const ends = [climb(0, across), climb(1, across)] as const;
		members.box(ends[0], ends[1], side, STRINGER);
		emitRail(members, ends, side);
		for (const foot of ends) members.box(foot, raised(foot), side, RAIL);
	}
}

/** Full-width landing on the wall side (-1) or far side (1), railed where no stair or bridge meets. */
function emitLanding(
	members: IndustrialMembers,
	{ at, side, outward, width, reach, landing }: TowerPlan,
	end: -1 | 1,
	y: number
): void {
	const [edge, inner] = [end * reach, end * (reach - landing)];
	members.box(at(0, edge, y), at(0, inner, y), side, [2 * width, LANDING_DEPTH], 'trim', 'slab');
	if (members.lod !== 0) return;
	const line = width - (LANE_GAP - STRINGER[0]) / 2;
	for (const across of [-line, line]) {
		emitRail(members, [at(across, edge, y), at(across, inner, y)], side);
	}
	if (end === 1) emitRail(members, [at(-width, edge, y), at(width, edge, y)], outward);
}

function emitRail(
	members: IndustrialMembers,
	[start, end]: readonly [Vector3, Vector3],
	side: Vector3
): void {
	members.box(raised(start), raised(end), side, RAIL);
}

function raised(point: Vector3): Vector3 {
	return point.clone().setY(point.y + RAIL_HEIGHT);
}
