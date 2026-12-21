/** Bakes Warren chords, perimeter exoskeletons and elevated roof frames. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import { claimRun, preferredLevels, type TierComponents } from './industrial-bands.ts';
import type { IndustrialMembers } from './industrial-members.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { ringTruss, TRUSS } from './industrial-ring-truss.ts';
import { section, UP, type WallEdge } from './industrial-sections.ts';
import { flushFrame } from './industrial-sweeps.ts';

const BELT_DEPTH = 1.15;
const EXO_REACH = 0.93;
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
		roofFrameBay(members, wall, gantry);
	}
}

/** One symmetric roof truss on two legs that stop under its bottom chord. */
function roofFrameBay(members: IndustrialMembers, wall: WallEdge, gantry: boolean): void {
	const reach = gantry ? 1.35 : -0.34;
	const heads = [0.17, 0.83].map((u) => wall.point(u, reach).addScaledVector(UP, 1.55));
	warrenTruss(members, heads[0], heads[1], gantry ? 0.88 : 1.24, gantry);
	for (const [i, u] of [0.17, 0.83].entries()) {
		const top = heads[i].clone().addScaledVector(UP, -TRUSS.chord / 2);
		members.box(wall.point(u, -0.36), top, wall.tangent, [0.2, 0.2]);
	}
}
