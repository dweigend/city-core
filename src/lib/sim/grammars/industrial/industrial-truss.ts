/** Bakes Warren chords, perimeter exoskeletons and elevated roof frames. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import { claimRun, preferredLevels, type TierComponents } from './industrial-bands.ts';
import type { IndustrialMembers } from './industrial-members.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { runEnds, section, UP } from './industrial-sections.ts';

const BELT_DEPTH = 1.15;

/** Emits a steel truss with near-view webbing and lower-detail primary chords. */
export function warrenTruss(
	members: IndustrialMembers,
	start: Vector3,
	end: Vector3,
	depth: number,
	accent = false
): void {
	const side = UP.clone().cross(end.clone().sub(start)).normalize();
	const raised = (point: Vector3) => point.clone().addScaledVector(UP, depth);
	const tone = accent ? 'accent' : 'metal';
	members.box(start, end, side, [0.15, 0.15], tone);
	members.box(raised(start), raised(end), side, [0.15, 0.15], tone);
	members.box(start, raised(start), side, [0.1, 0.1], tone);
	members.box(end, raised(end), side, [0.1, 0.1], tone);
	if (members.lod !== 0) return;
	const panels = Math.max(1, Math.min(16, Math.round(start.distanceTo(end) / 1.6)));
	for (let i = 0; i < panels; i++) {
		const a = start.clone().lerp(end, i / panels);
		const b = start.clone().lerp(end, (i + 1) / panels);
		members.box(i % 2 ? raised(a) : a, i % 2 ? b : raised(b), side, [0.09, 0.09], tone);
	}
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
	const { tier, members } = context;
	const opposite =
		catwalk !== undefined && catwalk > (tier.volume.bottomY + tier.volume.topY) / 2 ? 0 : 1;
	const result = claimRun(context, preferredLevels(tier, opposite), (y) => ({
		bottom: y - 0.08,
		top: y + 1.32,
		near: 0,
		far: BELT_DEPTH + 0.23
	}));
	if (!result) return;
	for (const edge of result.edges) {
		const wall = section(tier, edge, result.y);
		const [start, end] = runEnds(wall, BELT_DEPTH, 0.5, (neighbor) => result.edges.has(neighbor));
		warrenTruss(members, start, end, 1.12);
		for (const u of [0.24, 0.76])
			members.box(wall.point(u), start.clone().lerp(end, u), UP, [0.13, 0.13]);
	}
}

function emitExoskeleton(context: TierComponents): void {
	for (const [edge, role] of context.tier.edgeRoles.entries()) {
		if (role !== 'party') emitExoCourses(context, edge);
	}
}

function emitExoCourses({ tier, members, occupancy }: TierComponents, edge: number): void {
	const { tierIndex } = tier.volume;
	for (let i = 1; i < tier.storeys.length; i++) {
		const lower = section(tier, edge, tier.storeys[i - 1]);
		const upper = section(tier, edge, tier.storeys[i]);
		if (Math.min(lower.width, upper.width) < 0.6 || upper.y - lower.y < 0.28) continue;
		if (
			!occupancy.claimBands(tierIndex, edge, [
				{
					bottom: lower.y,
					top: upper.y,
					near: 0,
					far: 1.12
				}
			])
		)
			continue;
		emitExoBay(members, lower, upper);
	}
}

function emitExoBay(
	members: IndustrialMembers,
	lower: ReturnType<typeof section>,
	upper: ReturnType<typeof section>
): void {
	const reach = 0.93;
	const bottomLeft = lower.point(0.14, reach);
	const bottomRight = lower.point(0.86, reach);
	const topLeft = upper.point(0.14, reach);
	const topRight = upper.point(0.86, reach);
	members.box(bottomLeft, topLeft, lower.tangent, [0.15, 0.15]);
	members.box(bottomRight, topRight, lower.tangent, [0.15, 0.15]);
	members.box(topLeft, topRight, UP, [0.15, 0.15]);
	members.box(bottomLeft, lower.point(0.14), UP, [0.12, 0.12]);
	if (members.lod === 0) members.box(bottomLeft, topRight, upper.outward, [0.1, 0.1]);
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
		const reach = gantry ? 1.35 : -0.34;
		const a = wall.point(0.17, reach).addScaledVector(UP, 1.55);
		const b = wall.point(0.83, reach).addScaledVector(UP, 1.55);
		warrenTruss(members, a, b, gantry ? 0.88 : 1.24, gantry);
		for (const u of [0.17, 0.83])
			members.box(
				wall.point(u, -0.36),
				wall.point(u, reach).addScaledVector(UP, 1.55),
				wall.tangent,
				[0.2, 0.2]
			);
	}
}
