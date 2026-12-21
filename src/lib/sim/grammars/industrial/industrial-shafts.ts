/** Docks exterior stairs, cores, silos or chimneys on a free wall lane. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { TierComponents } from './industrial-bands.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { section, UP, type WallEdge } from './industrial-sections.ts';
import { warrenTruss } from './industrial-truss.ts';

const SIDE = {
	left: new Vector3(-1, 0, 0),
	right: new Vector3(1, 0, 0),
	back: new Vector3(0, 0, -1)
};
const HALF_WIDTH = { chimney: 1.08, stair: 1.08, 'twin-silos': 2.15, core: 1.24 };
type ShaftMode = Exclude<IndustrialParams['shaft'], 'off'>;

interface ShaftSite {
	readonly wall: WallEdge;
	readonly center: Vector3;
	readonly half: number;
	readonly depth: number;
	readonly top: number;
}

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
	const half = Math.min(HALF_WIDTH[mode], wall.width * 0.4);
	if (half < 0.27) return;
	const depth = mode === 'twin-silos' ? half * 0.54 : half;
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
	const height = mode === 'chimney' ? roofY + Math.max(2.4, (roofY - bottomY) * 0.24) : topY + 0.4;
	return { wall, center, half, depth, top: height };
}

function emitShaftBody(context: TierComponents, site: ShaftSite, mode: ShaftMode): void {
	const { members, tier } = context;
	if (mode === 'chimney') emitChimney(members, site);
	else if (mode === 'twin-silos') emitSilos(members, site);
	else emitTower(context, site, mode === 'stair');
	if (members.lod === 2) return;
	const maxBridgeY =
		tier.volume.openTop && site.wall.y > tier.volume.bottomY + 1 ? site.wall.y : tier.volume.topY;
	const levels = tier.storeys.slice(1, -1).filter((y) => y + 1.3 < maxBridgeY);
	for (const [i, y] of levels.entries()) {
		if (mode === 'chimney' && i !== 0) continue;
		if (mode === 'twin-silos' && i !== levels.length - 1) continue;
		emitBridge(context, site, y, mode === 'chimney');
	}
}

function emitChimney(members: TierComponents['members'], { center, depth, top }: ShaftSite): void {
	const head = center.clone().setY(top);
	if (members.lod > 0) {
		members.pipe(center, head, depth, 'wall');
		return;
	}
	const height = top - center.y;
	const base = center.clone().addScaledVector(UP, Math.min(1.7, height * 0.15));
	members.pipe(center, base, depth, 'plinth');
	const middle = center.clone().lerp(head, 0.63);
	members.pipe(base, middle, depth * 0.89, 'wall');
	members.pipe(middle, head, depth * 0.74, 'wall');
	members.pipe(head.clone().addScaledVector(UP, -0.3), head, depth * 0.88, 'metal');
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

function emitTower({ members, tier }: TierComponents, site: ShaftSite, stair: boolean): void {
	const { center, wall, top, half, depth } = site;
	if (!stair || members.lod === 2) {
		members.box(
			center,
			center.clone().setY(top),
			wall.tangent,
			[half * 1.8, depth * 1.8],
			'trim',
			'slab'
		);
		return;
	}
	const corners = [-1, 1].flatMap((u) =>
		[-1, 1].map((v) =>
			center
				.clone()
				.addScaledVector(wall.tangent, u * half * 0.8)
				.addScaledVector(wall.outward, v * depth * 0.8)
		)
	);
	for (const corner of corners)
		members.box(corner, corner.clone().setY(top), wall.tangent, [0.19, 0.19]);
	for (const [i, y] of tier.storeys.slice(1).entries()) {
		emitStairFlight(members, site, corners, tier.storeys[i], y);
	}
	members.box(
		center.clone().setY(top),
		center.clone().setY(top + 0.17),
		wall.tangent,
		[2 * half, 2 * depth],
		'roof',
		'slab'
	);
}

/** One flight on the tower's centerline, inside its posts, with mirrored handrails. */
function emitStairFlight(
	members: TierComponents['members'],
	{ wall, half }: ShaftSite,
	corners: readonly Vector3[],
	lower: number,
	y: number
): void {
	const start = corners[0].clone().lerp(corners[2], 0.5).setY(lower);
	const end = corners[1].clone().lerp(corners[3], 0.5).setY(y);
	members.box(start, end, wall.tangent, [half * 1.4, 0.11], 'trim', 'slab');
	if (members.lod !== 0) return;
	for (const sign of [-1, 1]) {
		const rail = wall.tangent
			.clone()
			.multiplyScalar(sign * half * 0.66)
			.setY(0.9);
		members.box(start.clone().add(rail), end.clone().add(rail), wall.tangent, [0.07, 0.07]);
	}
}

function emitBridge(
	{ members, tier }: TierComponents,
	site: ShaftSite,
	y: number,
	flue: boolean
): void {
	const wall = section(tier, site.wall.edge, y);
	const start = wall.point(0.5);
	const end = site.center
		.clone()
		.setY(y)
		.addScaledVector(wall.outward, -site.depth * 0.78);
	if (start.distanceTo(end) > 8 || wall.width < 0.6) return;
	if (flue) {
		members.pipe(start, end, Math.min(0.3, site.depth * 0.45));
		return;
	}
	const width = Math.min(site.half * 1.3, wall.width * 0.7);
	members.box(start, end, wall.tangent, [width, 0.14], 'trim', 'slab');
	for (const sign of [-1, 1]) {
		const lateral = wall.tangent.clone().multiplyScalar(sign * width * 0.48);
		warrenTruss(members, start.clone().add(lateral), end.clone().add(lateral), 0.96);
	}
}
