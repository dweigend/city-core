/** Docks exterior stairs, cores, silos or chimneys on a free wall lane and bridges them to doors. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import type { TierComponents } from './industrial-bands.ts';
import { emitChimney } from './industrial-chimney.ts';
import { emitCoreTower } from './industrial-core-tower.ts';
import { INDUSTRIAL_DETAIL } from './industrial-detail.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { section } from './industrial-sections.ts';
import { type ShaftMode, type ShaftSite, shaftSites } from './industrial-shaft-site.ts';
import { emitStairTower, LANDING_DEPTH, stairReach } from './industrial-stair-tower.ts';
import { INDUSTRIAL_FINISH } from './industrial-surfaces.ts';
import { warrenTruss } from './industrial-warren-truss.ts';

/** Share of a solid shaft's depth at which bridges and ducts end inside its shell. */
const DOCK_RATIO = 0.78;
const MAX_BRIDGE = 8;
/** Width and largest height of a passage at ground level. */
const VESTIBULE = [1.5, 2.5] as const;
/** Lift of a flue above the storey line, centered on the solid wall between two window rows. */
const FLUE_LIFT = 0.12;
/** Sleeve and flange around a flue: size in flue radii and reach from the wall in meters. */
const SLEEVE = [1.16, 0.6] as const;
const FLANGE = [1.42, 0.5, 0.6] as const;

/** Radius of a silo's foot ring in silo radii and its height in meters. */
const SKIRT = [1.11, 0.48] as const;

/** Reserves a docking lane, marks the bridge doors and emits the primary mass and its bridges. */
export function emitShaft(context: TierComponents, params: IndustrialParams, roofY: number): void {
	const { tier, occupancy } = context;
	const mode = params.shaft;
	if (mode === 'off') return;
	const { tierIndex, bottomY } = tier.volume;
	const site = shaftSites(context, params, mode, roofY).find(({ wall, top, span }) =>
		occupancy.claimBands(tierIndex, wall.edge, [
			{ bottom: bottomY, top: top + 1, near: 0, far: Infinity, span }
		])
	);
	if (site) emitShaftBody(context, site, mode);
}

function emitShaftBody(context: TierComponents, site: ShaftSite, mode: ShaftMode): void {
	const { members } = context;
	const { levels } = site;
	const open = mode === 'stair' && members.lod !== 2;
	emitMass(context, site, open ? 'open-stair' : mode);
	if (members.lod === 2) return;
	if (mode === 'chimney') {
		for (const y of levels.slice(0, 1)) emitFlue(context, site, y + FLUE_LIFT);
		return;
	}
	if (mode === 'core' && !levels.length) emitVestibule(context, site);
	const reach = open ? stairReach(site.depth) : site.depth * DOCK_RATIO;
	for (const y of mode === 'twin-silos' ? levels.slice(-1) : levels) {
		emitBridge(context, site, y, reach);
	}
}

/** Primary mass of a shaft. Distant stairs close to a solid core. */
function emitMass(
	{ members, tier }: TierComponents,
	site: ShaftSite,
	mode: ShaftMode | 'open-stair'
): void {
	switch (mode) {
		case 'chimney':
			emitChimney(members, site);
			return;
		case 'twin-silos':
			emitSilos(members, site);
			return;
		case 'open-stair': {
			const levels = site.levels.length ? site.levels : [tier.volume.topY];
			emitStairTower(members, { ...site, levels });
			return;
		}
		default:
			emitCoreTower(members, site, tier.storeys);
	}
}

/** Two shells clad like the facade under sheet-metal cones, on steel foot rings. */
function emitSilos(
	members: TierComponents['members'],
	{ center, wall, half, top }: ShaftSite
): void {
	const radius = half * 0.45;
	const height = top - center.y;
	const shoulder = height * 0.88;
	const shell = [
		[radius, 0],
		[radius, shoulder]
	] as const;
	const cone = [
		[radius, shoulder],
		[0, height]
	] as const;
	const skirt = [
		[radius * SKIRT[0], 0],
		[radius * SKIRT[0], SKIRT[1]],
		[radius, SKIRT[1]]
	] as const;
	for (const sign of [-1, 1]) {
		const foot = center.clone().addScaledVector(wall.tangent, sign * half * 0.53);
		const axis = [foot, foot.clone().setY(top)] as const;
		members.drum(axis, shell, 'wall');
		members.drum(axis, cone, 'roof', INDUSTRIAL_FINISH.roof);
		if (members.detail < INDUSTRIAL_DETAIL.fittings) continue;
		members.drum(axis, skirt, 'metal', INDUSTRIAL_FINISH.steel);
	}
}

/** Ground-floor passage to a core that no bridge reaches, where the storeys above are too low. */
function emitVestibule({ members, tier }: TierComponents, { wall, center, u }: ShaftSite): void {
	const { bottomY } = tier.volume;
	const height = Math.min(VESTIBULE[1], tier.storeys[1] - bottomY);
	const at = (point: Vector3) => point.clone().setY(bottomY + height / 2);
	const start = at(section(tier, wall.edge, bottomY).point(u));
	if (start.distanceTo(at(center)) > MAX_BRIDGE) return;
	members.box(start, at(center), wall.tangent, [VESTIBULE[0], height], 'trim', 'slab');
}

/** Smoke duct from the wall into the stack, with a flanged sleeve where it leaves the wall. */
function emitFlue({ members, tier }: TierComponents, site: ShaftSite, y: number): void {
	const { center, depth, wall, u } = site;
	const face = section(tier, wall.edge, y);
	const end = center
		.clone()
		.setY(y)
		.addScaledVector(wall.outward, -depth * DOCK_RATIO);
	if (face.point(u).distanceTo(end) > MAX_BRIDGE) return;
	const radius = Math.min(0.3, depth * 0.45);
	members.pipe(face.point(u), end, radius);
	members.pipe(face.point(u), face.point(u, SLEEVE[1]), radius * SLEEVE[0], 'metal');
	members.pipe(face.point(u, FLANGE[1]), face.point(u, FLANGE[2]), radius * FLANGE[0], 'metal');
}

/** Railed deck from a wall door to the docking edge, `reach` meters before the shaft's center. */
function emitBridge(
	{ members, tier, occupancy }: TierComponents,
	site: ShaftSite,
	y: number,
	reach: number
): void {
	const wall = section(tier, site.wall.edge, y);
	const start = wall.point(site.u);
	const end = site.center.clone().setY(y).addScaledVector(wall.outward, -reach);
	if (start.distanceTo(end) > MAX_BRIDGE) return;
	const { tierIndex } = tier.volume;
	if (site.bay !== undefined) {
		occupancy.markLanding(tierIndex, wall.edge, tier.storeys.indexOf(y), site.bay);
	}
	const width = Math.min(site.half * 1.3, wall.width * 0.7);
	members.box(start, end, wall.tangent, [width, LANDING_DEPTH], 'trim', 'slab');
	for (const sign of [-1, 1]) {
		const lateral = wall.tangent.clone().multiplyScalar(sign * width * 0.48);
		warrenTruss(members, start.clone().add(lateral), end.clone().add(lateral), 0.96);
	}
}
