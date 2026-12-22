/** Bakes walk-in shafts: open stair towers with switchback flights and concrete service cores. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import type { IndustrialMembers } from './industrial-members.ts';
import { PAINTS, paintOf } from './industrial-mesh.ts';
import { moved, UP } from './industrial-sections.ts';
import type { ShaftDock } from './industrial-shafts.ts';
import type { TierSite } from './industrial-tier-site.ts';
import { type Range, range } from './industrial-topology.ts';

/** Post axes and landing length of one stair tower in meters. */
interface TowerPlan extends ShaftDock {
	readonly width: number;
	readonly reach: number;
	readonly landing: number;
}

/** Thickness shared by landings and docking bridges, centered on the storey elevation. */
export const LANDING_DEPTH = 0.14;
const POST = [0.16, 0.16] as const;
const POST_SETBACK = 0.1;
const ROOF_DEPTH = 0.17;
const LANDING_LENGTH = 0.68;
/** Tallest pair of flights. Higher storeys repeat the switchback. */
const MAX_PAIR_RISE = 4.4;
/** Target rise of a step and thickness of its tread, and the gap between both lanes. */
const TREAD = { rise: 0.19, depth: 0.045 } as const;
const LANE_GAP = 0.14;
const STRINGER = [0.06, 0.24] as const;
const RAIL = { size: [0.06, 0.06], height: 0.95 } as const;

/** Solid share of the half extents that a core reserves, and its coping. */
const BODY_SHARE = 0.9;
const COPING = { height: 0.2, lip: 0.07 } as const;
/** Half height and depth of a V-joint between two pours, and its gap to a slit frame. */
const JOINT = { size: 0.05, gap: 0.12 } as const;
/** Slit size and the width of its frame, and the relief of glass and frame. */
const SLIT = { width: 0.26, height: 1.5, frame: 0.07 } as const;
const SLIT_RELIEF = { infill: 0.05, metal: 0.03 } as const;

/** Distance from the tower center to the edge of its docking landing. */
export function stairReach(depth: number): number {
	return depth - POST_SETBACK;
}

/** Flights that reach every served level on the wall side. Distant towers close to a solid core. */
export function emitStairTower(site: TierSite, dock: ShaftDock): void {
	const { members, tier } = site;
	if (members.lod === 2) {
		emitCoreTower(site, dock);
		return;
	}
	const { at, half, depth, bottom, top } = dock;
	const levels = dock.levels.length ? dock.levels : [tier.volume.topY];
	const side = dock.wall.tangent;
	const [width, reach] = [half - POST_SETBACK, stairReach(depth)];
	const plan = { ...dock, width, reach, landing: Math.min(LANDING_LENGTH, reach * 0.45) };
	for (const across of [-width, width]) {
		for (const out of [-reach, reach]) {
			members.box(at(across, out, bottom), at(across, out, top), side, POST);
		}
	}
	const roof = [2 * half, 2 * depth] as const;
	members.box(at(0, 0, top), at(0, 0, top + ROOF_DEPTH), side, roof, paintOf('roof', 'matte'));
	// Pairs of opposed flights lead from one served level to the next.
	for (const [i, level] of levels.entries()) {
		const base = levels[i - 1] ?? bottom;
		const flights = 2 * Math.max(1, Math.ceil((level - base) / MAX_PAIR_RISE - 1e-6));
		const rise = (level - base) / flights;
		for (const k of range(flights)) {
			const landing = base + (k + 1) * rise;
			emitFlight(members, plan, k % 2 ? 1 : -1, [base + k * rise, landing]);
			emitLanding(members, plan, k % 2 ? -1 : 1, landing);
		}
	}
}

/** The left lane (-1) climbs away from the wall and the right lane (1) returns to it. */
function emitFlight(members: IndustrialMembers, plan: TowerPlan, lane: -1 | 1, rises: Range): void {
	const { at, wall, width, reach, landing } = plan;
	const [bottom, top] = rises;
	const side = wall.tangent;
	const tread = width - LANE_GAP;
	const run = reach - landing;
	const rise = top - bottom;
	const climb = (share: number, across = 0) =>
		at((lane * width) / 2 + across, -lane * run * (2 * share - 1), bottom + rise * share);
	if (members.lod !== 0) {
		members.box(climb(0), climb(1), side, [tread, LANDING_DEPTH], PAINTS.trim);
		return;
	}
	const risers = Math.max(2, Math.round(rise / TREAD.rise));
	for (const i of range(risers).slice(1)) {
		const y = bottom + (rise * i) / risers + LANDING_DEPTH / 2 - TREAD.depth / 2;
		const [from, to] = [i - 1, i].map((step) => climb(step / (risers - 1)).setY(y));
		members.box(from, to, side, [tread, TREAD.depth], PAINTS.trim);
	}
	for (const edge of [-1, 1]) {
		const across = (edge * (tread + STRINGER[0])) / 2;
		const [foot, head] = [climb(0, across), climb(1, across)];
		members.box(foot, head, side, STRINGER);
		emitRail(members, foot, head, side);
		for (const end of [foot, head]) {
			members.box(end, moved(end, UP, RAIL.height), side, RAIL.size);
		}
	}
}

/** Landing on the wall side (-1) or far side (1), railed where no stair or bridge meets. */
function emitLanding(members: IndustrialMembers, plan: TowerPlan, end: -1 | 1, y: number): void {
	const { at, wall, width, reach, landing } = plan;
	const side = wall.tangent;
	const [edge, inner] = [end * reach, end * (reach - landing)];
	const size = [2 * width, LANDING_DEPTH] as const;
	members.box(at(0, edge, y), at(0, inner, y), side, size, PAINTS.trim);
	if (members.lod !== 0) return;
	const line = width - (LANE_GAP - STRINGER[0]) / 2;
	for (const across of [-line, line]) {
		emitRail(members, at(across, edge, y), at(across, inner, y), side);
	}
	if (end === 1) emitRail(members, at(-width, edge, y), at(width, edge, y), wall.outward);
}

function emitRail(members: IndustrialMembers, start: Vector3, end: Vector3, side: Vector3): void {
	members.box(moved(start, UP, RAIL.height), moved(end, UP, RAIL.height), side, RAIL.size);
}

/** Emits the core. Pour joints frame every window row; joints and frames appear at LOD 0 only. */
export function emitCoreTower({ members, tier }: TierSite, dock: ShaftDock): void {
	const { at, wall, bottom, top } = dock;
	const { storeys } = tier;
	const [half, depth] = [dock.half * BODY_SHARE, dock.depth * BODY_SHARE];
	const ring = (y: number, inset = 0) => {
		const [across, out] = [half - inset, depth - inset];
		return [at(-across, -out, y), at(across, -out, y), at(across, out, y), at(-across, out, y)];
	};
	if (members.lod === 2) {
		members.sweep([ring(bottom), ring(top)], PAINTS.trim);
		return;
	}
	const windows = storeys.slice(1).flatMap((ceiling, i) => {
		const tall = ceiling - storeys[i] > SLIT.height + 4 * JOINT.gap;
		return tall && ceiling <= top ? [(storeys[i] + ceiling) / 2] : [];
	});
	const reach = SLIT.height / 2 + SLIT.frame + JOINT.gap;
	const joints = members.lod === 0 ? windows.flatMap((y) => [y - reach, y + reach]) : [];
	const { size } = JOINT;
	const rings = joints.flatMap((y) => [ring(y - size), ring(y, size), ring(y + size)]);
	const cap = top - COPING.height;
	members.sweep([ring(bottom), ...rings, ring(cap)], PAINTS.trim);
	members.sweep([ring(cap, -COPING.lip), ring(top, -COPING.lip)], paintOf('metal', 'matte'));
	for (const y of windows) {
		emitSlit(members, at(0, depth, y), wall.tangent);
		emitSlit(members, at(half, 0, y), wall.outward);
		emitSlit(members, at(-half, 0, y), wall.outward);
	}
}

/** Window slit on one face of a core, with its frame at LOD 0. */
function emitSlit(members: IndustrialMembers, center: Vector3, side: Vector3): void {
	const panel = (tone: keyof typeof SLIT_RELIEF, border: number) => {
		const half = SLIT.height / 2 + border;
		const size = [SLIT.width + 2 * border, 2 * SLIT_RELIEF[tone]] as const;
		const [foot, head] = [moved(center, UP, -half), moved(center, UP, half)];
		members.box(foot, head, side, size, paintOf(tone, 'matte'));
	};
	panel('infill', 0);
	if (members.lod === 0) panel('metal', SLIT.frame);
}
