/** Bakes Warren chords, perimeter exoskeletons and elevated roof frames. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import { claimRun, preferredLevels, type TierComponents } from './industrial-bands.ts';
import type { IndustrialMembers } from './industrial-members.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { ringTruss, TRUSS } from './industrial-ring-truss.ts';
import { parapetRise } from './industrial-roof.ts';
import { section, UP, type WallEdge } from './industrial-sections.ts';
import { flushFrame } from './industrial-sweeps.ts';
import { turn } from './industrial-topology.ts';

const BELT_DEPTH = 1.15;
const EXO_REACH = 0.93;
/** Bottom chord of a roof frame above its deck, and the frame's inset from both wall ends. */
const FRAME_RISE = 1.55;
const FRAME_INSET = 0.17;
const FRAME_AXES = [FRAME_INSET, 1 - FRAME_INSET] as const;
const LEG = 0.2;
/** Crane truss and parapet post offsets from the wall face. */
const GANTRY_REACH = 1.35;
const GANTRY_POST = -0.155;
/** Gap between two gantries at an inner corner and the shortest useful truss, in meters. */
const GANTRY_CLEARANCE = 0.4;
const MIN_GANTRY = 1;

/** Emits a flush steel truss: full-width chords, posts between them and mirror-symmetric webs. */
export function warrenTruss(
	members: IndustrialMembers,
	start: Vector3,
	end: Vector3,
	depth: number,
	accent = false
): void {
	const panels = 2 * Math.max(1, Math.min(8, Math.round(start.distanceTo(end) / 3.2)));
	const raised = (point: Vector3) => point.clone().addScaledVector(UP, depth);
	flushFrame(members, [start, end], [raised(start), raised(end)], TRUSS, [
		panels,
		accent ? 'accent' : 'metal'
	]);
}

/** Places trusses into free bands, or onto the selected roof for overhead modes. */
export function emitTruss(
	context: TierComponents,
	mode: IndustrialParams['truss'],
	catwalk: number | undefined
): void {
	if (mode === 'off' || context.members.lod === 2) return;
	if (mode === 'belt') {
		emitBelt(context, catwalk);
		return;
	}
	if (mode === 'exoskeleton') {
		emitExoskeleton(context);
		return;
	}
	emitRoofFrame(context, mode === 'gantry');
}

function emitBelt(context: TierComponents, catwalk: number | undefined): void {
	const { tier } = context;
	const opposite =
		catwalk !== undefined && catwalk > (tier.volume.bottomY + tier.volume.topY) / 2 ? 0 : 1;
	const result = claimRun(context, preferredLevels(tier, opposite), (y) => ({
		bottom: y - 0.08,
		top: y + 1.32,
		near: 0,
		far: BELT_DEPTH + 0.23
	}));
	if (!result) return;
	const levels = [result.y + TRUSS.chord / 2, result.y + 1.12];
	ringTruss(context, { edges: result.edges, levels, reach: BELT_DEPTH, panel: 1.6, tieAll: false });
}

function emitExoskeleton(context: TierComponents): void {
	const { tier, occupancy } = context;
	const { tierIndex, bottomY, topY } = tier.volume;
	const levels = tier.storeys.filter((y) =>
		tier.edgeRoles.every((role, edge) => role === 'party' || section(tier, edge, y).width >= 0.6)
	);
	if (levels.length < 2) return;
	const band = { bottom: levels[0], top: levels[levels.length - 1], near: 0, far: 1.12 };
	const edges = tier.edgeRoles.flatMap((role, edge) =>
		role !== 'party' && occupancy.claimBands(tierIndex, edge, [band]) ? [edge] : []
	);
	const half = TRUSS.chord / 2;
	const chords = levels.map((y) => Math.min(topY - half, Math.max(bottomY + half, y)));
	const run = { edges: new Set(edges), levels: chords, reach: EXO_REACH, panel: 3.2 };
	ringTruss(context, { ...run, tieAll: true });
}

function emitRoofFrame({ tier, members, occupancy }: TierComponents, gantry: boolean): void {
	const { tierIndex, bottomY, topY, openTop } = tier.volume;
	const station = tier.profile.find(({ ring }) => ring === tier.reference);
	const deck = openTop ? Math.min(topY - 0.5, station?.y ?? topY) : topY;
	if (deck <= bottomY) return;
	for (const [edge] of tier.edgeRoles.entries()) {
		const wall = section(tier, edge, deck);
		if (
			wall.width < 1.5 ||
			!occupancy.claimBands(tierIndex, edge, [
				{
					bottom: deck,
					top: deck + 3.2,
					near: -0.5,
					far: 1.6
				}
			])
		)
			continue;
		if (gantry) gantryBay(members, wall, openTop ? 0 : parapetRise(tier));
		else roofFrameBay(members, wall);
	}
}

/** One symmetric roof truss on two legs that stop under its bottom chord. */
function roofFrameBay(members: IndustrialMembers, wall: WallEdge): void {
	const heads = FRAME_AXES.map((u) => wall.point(u, -0.34).addScaledVector(UP, FRAME_RISE));
	warrenTruss(members, heads[0], heads[1], 1.24);
	for (const [i, u] of FRAME_AXES.entries()) {
		const top = heads[i].clone().addScaledVector(UP, -TRUSS.chord / 2);
		members.box(wall.point(u, -0.36), top, wall.tangent, [LEG, LEG]);
	}
}

/** One crane truss carried in front of the wall by cantilevers on upright parapet posts. */
function gantryBay(members: IndustrialMembers, wall: WallEdge, parapet: number): void {
	const [first, last] = gantryAxes(wall);
	if ((last - first) * wall.width < MIN_GANTRY) return;
	const heads = [first, last].map((u) =>
		wall.point(u, GANTRY_REACH).addScaledVector(UP, FRAME_RISE)
	);
	warrenTruss(members, heads[0], heads[1], 0.88, true);
	const beam = FRAME_RISE - TRUSS.chord / 2 - LEG / 2;
	for (const u of [first, last]) {
		const at = (offset: number, rise: number) => wall.point(u, offset).addScaledVector(UP, rise);
		members.box(at(GANTRY_POST - LEG / 2, beam), at(GANTRY_REACH + LEG / 2, beam), UP, [LEG, LEG]);
		members.box(at(GANTRY_POST, parapet), at(GANTRY_POST, beam - LEG / 2), wall.tangent, [
			LEG,
			LEG
		]);
		if (members.lod === 0) {
			const knee = at(GANTRY_POST + LEG / 2, parapet + 0.15);
			members.box(knee, at(GANTRY_REACH * 0.6, beam - LEG / 2), wall.tangent, [0.1, 0.1]);
		}
	}
}

/** Truss ends in edge fractions, held back from inner corners where neighboring gantries meet. */
function gantryAxes({ ring, edge, next, width }: WallEdge): readonly [number, number] {
	const count = ring.length;
	const setback = Math.max(FRAME_INSET, (GANTRY_REACH + GANTRY_CLEARANCE) / width);
	const inset = (corner: number) => {
		const [before, after] = [ring[(corner + count - 1) % count], ring[(corner + 1) % count]];
		return turn(before, ring[corner], after) > 0 ? setback : FRAME_INSET;
	};
	return [inset(edge), 1 - inset(next)];
}
