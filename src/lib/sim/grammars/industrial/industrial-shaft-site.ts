/** Finds the best wall lane for an exterior shaft and the storeys its bridges reach. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { TierComponents } from './industrial-bands.ts';
import type { EdgeSpan } from './industrial-occupancy.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { section, type WallEdge } from './industrial-sections.ts';
import { STAIR_HEADROOM, type StairSite } from './industrial-stair-tower.ts';
import { bayCount, edgeWidth, type TierLattice, turn } from './industrial-topology.ts';

/** Exterior shaft type. */
export type ShaftMode = Exclude<IndustrialParams['shaft'], 'off'>;

/** Dock on one wall; `levels` lists the storeys whose bridges reach that wall. */
export interface ShaftSite extends StairSite {
	/** Edge fraction of the shaft axis, and the bay on that axis if one is centered there. */
	readonly u: number;
	readonly bay?: number;
	/** Wall lane covered by the shaft and its bridges. */
	readonly span: EdgeSpan;
}

const SIDE = {
	left: new Vector3(-1, 0, 0),
	right: new Vector3(1, 0, 0),
	back: new Vector3(0, 0, -1)
};
const HALF_WIDTH = { chimney: 1.08, stair: 1.08, 'twin-silos': 2.15, core: 1.24 };
/** Narrowest useful half-width: two flights side by side, or two silos of 0.9 m radius. */
const MIN_HALF = { chimney: 0.27, stair: 0.8, 'twin-silos': 2, core: 0.27 };
/** Smallest half-width a facet has to offer before the shaft widens past it. */
const MIN_FITTED = 0.27;
/** Half extent of the stair tower away from the wall, sized for flights near 45 degrees. */
const STAIR_DEPTH = 1.68;
/** Clear gap between a wall and its shaft, and around the shaft. */
const DOCK_GAP = 1.05;
const CLEARANCE = 0.15;
/** Clear height below the roof line above a bridge door, or above a flue. */
const DOOR_HEADROOM = 1.9;
const FLUE_HEADROOM = 1.3;
const MIN_BRIDGE_WALL = 0.6;

/** Docks that fit the tier, best orientation first. */
export function shaftSites(
	context: TierComponents,
	params: IndustrialParams,
	mode: ShaftMode,
	roofY: number
): ShaftSite[] {
	const preferred = SIDE[params.shaftSide];
	return context.tier.edgeRoles
		.flatMap((role, edge) => {
			const site = role === 'party' ? undefined : fitSite(context, edge, mode, params, roofY);
			if (!site) return [];
			return [{ site, score: site.wall.outward.dot(preferred) - (role === 'street' ? 0.1 : 0) }];
		})
		.sort((a, b) => b.score - a.score)
		.map(({ site }) => site);
}

/** Docks on a bay axis so that bridges meet doors, or on the wall's middle where that is blocked. */
function fitSite(
	context: TierComponents,
	edge: number,
	mode: ShaftMode,
	params: IndustrialParams,
	roofY: number
): ShaftSite | undefined {
	const { tier } = context;
	const { topY } = tier.volume;
	const shoulder = tier.profile.find(({ ring }) => ring === tier.reference)?.y ?? topY;
	const wall = section(tier, edge, shoulder);
	const bays = bayCount(edgeWidth(tier.reference, edge), params.bayWidth);
	const bay = Math.floor(bays / 2);
	const axis = (bay + 0.5) / bays;
	const middle = { u: 0.5, bay: bays % 2 ? bay : undefined };
	const lanes = mode === 'chimney' || axis === 0.5 ? [middle] : [{ u: axis, bay }, middle];
	for (const lane of lanes) {
		const site = siteAt(context, wall, mode, lane, roofY);
		if (site) return site;
	}
}

function siteAt(
	{ tier, members }: TierComponents,
	wall: WallEdge,
	mode: ShaftMode,
	lane: Pick<ShaftSite, 'u' | 'bay'>,
	roofY: number
): ShaftSite | undefined {
	const { bottomY, topY } = tier.volume;
	const fitted = Math.min(HALF_WIDTH[mode], wall.width * 0.4);
	const half = Math.max(MIN_HALF[mode], fitted);
	const reach = half + CLEARANCE;
	if (fitted < MIN_FITTED || (half > fitted && !isConvexEdge(wall))) return;
	const depth = { chimney: half, core: half, stair: STAIR_DEPTH, 'twin-silos': half * 0.54 }[mode];
	const center = wall.point(lane.u, depth + DOCK_GAP).setY(bottomY);
	const limits = [-1, 1].flatMap((side) =>
		[-1, 1].map((front) =>
			center
				.clone()
				.addScaledVector(wall.tangent, side * reach)
				.addScaledVector(wall.outward, front * (depth + CLEARANCE))
		)
	);
	if (!members.fits(limits)) return;
	const levels = bridgeLevels(tier, wall, mode === 'chimney' ? FLUE_HEADROOM : DOOR_HEADROOM);
	const top = shaftTop(mode, [bottomY, topY, roofY], levels);
	const span = [lane.u - reach / wall.width, lane.u + reach / wall.width] as const;
	return { ...lane, wall, center, half, depth, levels, top, span };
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
function bridgeLevels(tier: TierLattice, wall: WallEdge, headroom: number): number[] {
	const { bottomY, topY, openTop } = tier.volume;
	const limit = openTop && wall.y > bottomY + 1 ? wall.y : topY;
	return tier.storeys
		.slice(1, -1)
		.filter((y) => y + headroom < limit && section(tier, wall.edge, y).width >= MIN_BRIDGE_WALL);
}

/** Whether both corners of the wall turn outward, leaving room beside a narrow facet. */
function isConvexEdge({ ring, edge, next }: WallEdge): boolean {
	const count = ring.length;
	return [edge, next].every(
		(corner) =>
			turn(ring[(corner + count - 1) % count], ring[corner], ring[(corner + 1) % count]) <= 0
	);
}
