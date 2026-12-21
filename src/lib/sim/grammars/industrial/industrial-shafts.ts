/** Docks exterior stairs, cores, silos or chimneys on a free wall lane. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { TierComponents } from './industrial-bands.ts';
import { emitChimney } from './industrial-chimney.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { section, UP, type WallEdge } from './industrial-sections.ts';
import {
	emitStairTower,
	LANDING_DEPTH,
	STAIR_HEADROOM,
	type StairSite,
	stairReach
} from './industrial-stair-tower.ts';
import type { TierLattice } from './industrial-topology.ts';
import { warrenTruss } from './industrial-truss.ts';

const SIDE = {
	left: new Vector3(-1, 0, 0),
	right: new Vector3(1, 0, 0),
	back: new Vector3(0, 0, -1)
};
const HALF_WIDTH = { chimney: 1.08, stair: 1.08, 'twin-silos': 2.15, core: 1.24 };
type ShaftMode = Exclude<IndustrialParams['shaft'], 'off'>;

/** Half extent of the stair tower away from the wall, sized for flights near 45 degrees. */
const STAIR_DEPTH = 1.68;
/** Narrowest half-width that still fits two flights side by side. */
const MIN_STAIR_HALF = 0.8;
/** Share of a solid shaft's depth at which bridges and ducts end inside its shell. */
const DOCK_RATIO = 0.78;
const MAX_BRIDGE = 8;

/** Dock on one wall; `levels` lists the storeys whose bridges reach that wall. */
type ShaftSite = StairSite;

/** Reserves a horizontal docking lane and emits the chosen primary mass and landings. */
export function emitShaft(context: TierComponents, params: IndustrialParams, roofY: number): void {
	const { tier, occupancy } = context;
	const mode = params.shaft;
	if (mode === 'off') return;
	const { tierIndex, bottomY } = tier.volume;
	const preferred = SIDE[params.shaftSide];
	const sites = tier.edgeRoles
		.flatMap((role, edge) => {
			const site = role === 'party' ? undefined : shaftSite(context, edge, mode, roofY);
			if (!site) return [];
			return [{ site, score: site.wall.outward.dot(preferred) - (role === 'street' ? 0.1 : 0) }];
		})
		.sort((a, b) => b.score - a.score);
	for (const { site } of sites) {
		if (
			!occupancy.claimBands(tierIndex, site.wall.edge, [
				{
					bottom: bottomY,
					top: site.top + 1,
					near: 0,
					far: Infinity
				}
			])
		)
			continue;
		emitShaftBody(context, site, mode);
		return;
	}
}

function shaftSite(
	{ tier, members }: TierComponents,
	edge: number,
	mode: ShaftMode,
	roofY: number
): ShaftSite | undefined {
	const { bottomY, topY } = tier.volume;
	const shoulder = tier.profile.find(({ ring }) => ring === tier.reference)?.y ?? topY;
	const wall = section(tier, edge, shoulder);
	const fitted = Math.min(HALF_WIDTH[mode], wall.width * 0.4);
	if (fitted < 0.27) return;
	const half = mode === 'stair' ? Math.max(MIN_STAIR_HALF, fitted) : fitted;
	const depth = { chimney: half, core: half, stair: STAIR_DEPTH, 'twin-silos': half * 0.54 }[mode];
	const center = wall.point(0.5, depth + 1.05).setY(bottomY);
	const limits = [-1, 1].flatMap((side) =>
		[-1, 1].map((front) =>
			center
				.clone()
				.addScaledVector(wall.tangent, side * (half + 0.15))
				.addScaledVector(wall.outward, front * (depth + 0.15))
		)
	);
	if (!members.fits(limits)) return;
	const levels = bridgeLevels(tier, wall);
	return { wall, center, half, depth, levels, top: shaftTop(mode, [bottomY, topY, roofY], levels) };
}

function shaftTop(
	mode: ShaftMode,
	[bottomY, topY, roofY]: readonly [number, number, number],
	levels: readonly number[]
): number {
	if (mode === 'chimney') return roofY + Math.max(2.4, (roofY - bottomY) * 0.24);
	if (mode === 'stair') return (levels[levels.length - 1] ?? topY) + STAIR_HEADROOM;
	return topY + 0.4;
}

/** Storeys with a wide enough wall and headroom for a bridge. */
function bridgeLevels(tier: TierLattice, wall: WallEdge): number[] {
	const { bottomY, topY, openTop } = tier.volume;
	const limit = openTop && wall.y > bottomY + 1 ? wall.y : topY;
	return tier.storeys
		.slice(1, -1)
		.filter((y) => y + 1.3 < limit && section(tier, wall.edge, y).width >= 0.6);
}

function emitShaftBody(context: TierComponents, site: ShaftSite, mode: ShaftMode): void {
	const { members, tier } = context;
	const { levels } = site;
	const open = mode === 'stair' && members.lod !== 2;
	if (mode === 'chimney') emitChimney(members, site);
	else if (mode === 'twin-silos') emitSilos(members, site);
	else if (!open) emitCore(members, site);
	else emitStairTower(members, levels.length ? site : { ...site, levels: [tier.volume.topY] });
	if (members.lod === 2) return;
	if (mode === 'chimney') {
		for (const y of levels.slice(0, 1)) emitFlue(context, site, y);
		return;
	}
	const reach = open ? stairReach(site.depth) : site.depth * DOCK_RATIO;
	for (const y of mode === 'twin-silos' ? levels.slice(-1) : levels) {
		emitBridge(context, site, y, reach);
	}
}

function emitSilos(
	members: TierComponents['members'],
	{ center, wall, half, top }: ShaftSite
): void {
	const radius = half * 0.45;
	for (const sign of [-1, 1]) {
		const foot = center.clone().addScaledVector(wall.tangent, sign * half * 0.53);
		const shoulder = foot.clone().lerp(foot.clone().setY(top), 0.88);
		members.pipe(foot, shoulder, radius, 'wall');
		members.pipe(shoulder, foot.clone().setY(top), radius, 'roof', 'cone');
		if (members.lod === 0)
			members.pipe(foot, foot.clone().addScaledVector(UP, 0.48), radius * 1.11, 'metal');
	}
}

function emitCore(
	members: TierComponents['members'],
	{ center, wall, half, depth, top }: ShaftSite
): void {
	const size = [half * 1.8, depth * 1.8] as const;
	members.box(center, center.clone().setY(top), wall.tangent, size, 'trim', 'slab');
}

/** Smoke duct from the wall into the stack. */
function emitFlue({ members, tier }: TierComponents, site: ShaftSite, y: number): void {
	const { center, depth, wall } = site;
	const start = section(tier, wall.edge, y).point(0.5);
	const end = center
		.clone()
		.setY(y)
		.addScaledVector(wall.outward, -depth * DOCK_RATIO);
	if (start.distanceTo(end) <= MAX_BRIDGE) members.pipe(start, end, Math.min(0.3, depth * 0.45));
}

/** Railed deck from the wall to the docking edge, `reach` meters before the shaft's center. */
function emitBridge(
	{ members, tier }: TierComponents,
	site: ShaftSite,
	y: number,
	reach: number
): void {
	const wall = section(tier, site.wall.edge, y);
	const start = wall.point(0.5);
	const end = site.center.clone().setY(y).addScaledVector(wall.outward, -reach);
	if (start.distanceTo(end) > MAX_BRIDGE) return;
	const width = Math.min(site.half * 1.3, wall.width * 0.7);
	members.box(start, end, wall.tangent, [width, LANDING_DEPTH], 'trim', 'slab');
	for (const sign of [-1, 1]) {
		const lateral = wall.tangent.clone().multiplyScalar(sign * width * 0.48);
		warrenTruss(members, start.clone().add(lateral), end.clone().add(lateral), 0.96);
	}
}
