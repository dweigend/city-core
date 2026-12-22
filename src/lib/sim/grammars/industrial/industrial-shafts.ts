/** Docks stairs, cores, silos or chimneys on a free wall lane and bridges them to doors. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { PAINTS, paintOf } from './industrial-mesh.ts';
import { moved, type WallEdge } from './industrial-sections.ts';
import type { TierSite } from './industrial-tier-site.ts';
import { isReflex, type Range } from './industrial-topology.ts';
import { emitCoreTower, emitStairTower, LANDING_DEPTH, stairReach } from './industrial-towers.ts';
import { straightTruss } from './industrial-truss-frame.ts';

/** Edge fraction of a shaft axis, and the bay on that axis if one is centered there. */
interface Lane {
	readonly u: number;
	readonly bay?: number;
}

/** Footprint of one shaft beside a wall in meters, with its half extents along and across it. */
export interface ShaftDock extends Lane {
	readonly wall: WallEdge;
	/** Edge fractions covered by the shaft and its bridges. */
	readonly span: Range;
	/** Position along the wall, away from it and in world elevation, from the shaft's axis. */
	readonly at: (across: number, out: number, y: number) => Vector3;
	readonly half: number;
	readonly depth: number;
	readonly bottom: number;
	readonly top: number;
	/** Storeys whose bridges reach the wall, in ascending order. */
	readonly levels: readonly number[];
}

const SIDE = { left: new Vector3(-1), right: new Vector3(1), back: new Vector3(0, 0, -1) };
/** Preferred and narrowest useful half-width, and depth: two flights or silos outgrow a core. */
const SIZE = {
	chimney: { half: 1.08, min: 0.27, depth: (half: number) => half },
	stair: { half: 1.08, min: 0.8, depth: () => 1.68 },
	'twin-silos': { half: 2.15, min: 2, depth: (half: number) => half * 0.54 },
	core: { half: 1.24, min: 0.27, depth: (half: number) => half }
};
/** Smallest fitting half-width, and the clear gap in front of the wall and around the shaft. */
const DOCK = { minFit: 0.27, gap: 1.05, clearance: 0.15 } as const;
/** Clear height below the roof line above a bridge door or a flue, and above the top landing. */
const HEADROOM = { door: 1.9, flue: 1.3, stair: 2.55 } as const;

/** Share of a solid shaft's depth at which bridges and ducts end inside its shell. */
const DOCK_RATIO = 0.78;
/** Longest bridge, height of its truss and narrowest wall that carries it, in meters. */
const BRIDGE = { max: 8, truss: 0.96, minWall: 0.6 } as const;
/** Width and largest height of a passage at ground level. */
const VESTIBULE = { width: 1.5, height: 2.5 } as const;
/** Lift of a flue above the storey line, centered on the solid wall between two window rows. */
const FLUE_LIFT = 0.12;
/** Radius of a silo's foot ring in silo radii and its height in meters. */
const SKIRT = { ratio: 1.11, height: 0.48 } as const;
/** Shaft, neck, collar and flue radii in plinth radii; collar height and flue depth in meters. */
const STACK = { radii: [0.89, 0.74, 0.88, 0.6], collar: 0.34, flue: 1.1 } as const;

/** Primary mass of every shaft type. */
const MASSES = {
	chimney: emitChimney,
	stair: emitStairTower,
	'twin-silos': emitSilos,
	core: emitCoreTower
};

/** Reserves a docking lane, marks the bridge doors and emits the primary mass and its bridges. */
export function emitShaft(site: TierSite, roofY: number): void {
	const mode = site.params.shaft;
	if (mode === 'off') return;
	const dock = shaftDocks(site, roofY).find(({ wall, bottom, top, span }) =>
		site.claim(wall.edge, { bottom, top: top + 1, near: 0, far: Infinity, span })
	);
	if (!dock) return;
	MASSES[mode](site, dock);
	if (site.members.lod === 2) return;
	const { levels, depth } = dock;
	if (mode === 'core' && !levels.length) emitVestibule(site, dock);
	if (mode === 'chimney' && levels.length) emitFlue(site, dock);
	if (mode === 'chimney') return;
	const reach = mode === 'stair' ? stairReach(depth) : depth * DOCK_RATIO;
	const served = mode === 'twin-silos' ? levels.slice(-1) : levels;
	for (const y of served) emitBridge(site, dock, y, reach);
}

/** A stepped stack clad like the facade, with a metal collar around an open, dark flue. */
function emitChimney({ members }: TierSite, { at, bottom, top, depth }: ShaftDock): void {
	const axis = [at(0, 0, bottom), at(0, 0, top)] as const;
	const height = top - bottom;
	if (members.lod > 0) {
		members.drum(axis, PAINTS.wall, [depth, 0], [depth, height], [0, height]);
		return;
	}
	const [foot, neck, lip, flue] = STACK.radii.map((ratio) => ratio * depth);
	const plinth = Math.min(1.7, height * 0.15);
	const [taper, rim, soot] = [height * 0.63, height - STACK.collar, height - STACK.flue];
	members.drum(axis, PAINTS.plinth, [depth, 0], [depth, plinth], [foot, plinth]);
	members.drum(axis, PAINTS.wall, [foot, plinth], [foot, taper], [neck, taper], [neck, rim]);
	members.drum(axis, PAINTS.steel, [flue, rim], [lip, rim], [lip, height], [flue, height]);
	members.drum(axis, paintOf('metal', 'interior'), [flue, height], [flue, soot], [0, soot]);
}

/** Two shells clad like the facade under sheet-metal cones, on steel foot rings. */
function emitSilos({ members }: TierSite, { at, half, bottom, top }: ShaftDock): void {
	const radius = half * 0.45;
	const height = top - bottom;
	const shoulder = height * 0.88;
	const [skirt, step] = [radius * SKIRT.ratio, SKIRT.height];
	for (const across of [-half * 0.53, half * 0.53]) {
		const axis = [at(across, 0, bottom), at(across, 0, top)] as const;
		members.drum(axis, PAINTS.wall, [radius, 0], [radius, shoulder]);
		members.drum(axis, PAINTS.roof, [radius, shoulder], [0, height]);
		if (!members.shows('fittings')) continue;
		members.drum(axis, PAINTS.steel, [skirt, 0], [skirt, step], [radius, step]);
	}
}

/** Ground-floor passage to a core that no bridge reaches, where the storeys above are too low. */
function emitVestibule(site: TierSite, { wall, at, u, bottom }: ShaftDock): void {
	const height = Math.min(VESTIBULE.height, site.tier.storeys[1] - bottom);
	const middle = bottom + height / 2;
	const [start, end] = [site.wall(wall.edge, bottom).point(u).setY(middle), at(0, 0, middle)];
	if (start.distanceTo(end) > BRIDGE.max) return;
	site.members.box(start, end, wall.tangent, [VESTIBULE.width, height], PAINTS.trim);
}

/** Smoke duct from the lowest storey line into the stack, with a flanged sleeve at the wall. */
function emitFlue(site: TierSite, { at, depth, wall, u, levels }: ShaftDock): void {
	const y = levels[0] + FLUE_LIFT;
	const outlet = site.wall(wall.edge, y);
	const [start, end] = [outlet.point(u), at(0, -depth * DOCK_RATIO, y)];
	if (start.distanceTo(end) > BRIDGE.max) return;
	const radius = Math.min(0.3, depth * 0.45);
	site.members.pipe(start, end, radius);
	site.members.pipe(start, outlet.point(u, 0.6), radius * 1.16, 'metal');
	site.members.pipe(outlet.point(u, 0.5), outlet.point(u, 0.6), radius * 1.42, 'metal');
}

/** Railed deck from a wall door to the docking edge, `reach` meters before the shaft's center. */
function emitBridge(site: TierSite, dock: ShaftDock, y: number, reach: number): void {
	const { members, tier } = site;
	const wall = site.wall(dock.wall.edge, y);
	const [start, end] = [wall.point(dock.u), dock.at(0, -reach, y)];
	if (start.distanceTo(end) > BRIDGE.max) return;
	if (dock.bay !== undefined) site.markLanding(wall.edge, tier.storeys.indexOf(y), dock.bay);
	const width = Math.min(dock.half * 1.3, wall.width * 0.7);
	members.box(start, end, wall.tangent, [width, LANDING_DEPTH], PAINTS.trim);
	for (const across of [-width * 0.48, width * 0.48]) {
		const railed = (point: Vector3) => moved(point, wall.tangent, across);
		straightTruss(site, [railed(start), railed(end)], BRIDGE.truss, 'metal');
	}
}

/** Docks that fit the tier, best orientation first. */
function shaftDocks(site: TierSite, roofY: number): ShaftDock[] {
	const score = ({ wall }: ShaftDock) => {
		const street = site.tier.edgeRoles[wall.edge] === 'street';
		return wall.outward.dot(SIDE[site.params.shaftSide]) - (street ? 0.1 : 0);
	};
	const docks = [...site.open].flatMap((edge) => {
		// Bridges meet doors on a bay axis. The wall's middle serves where that is blocked.
		const bays = site.bays(edge);
		const bay = Math.floor(bays / 2);
		const middle = { u: 0.5, bay: bays % 2 ? bay : undefined };
		const lanes = [{ u: (bay + 0.5) / bays, bay }, middle];
		if (site.params.shaft === 'chimney' || bays % 2) lanes.shift();
		return lanes.flatMap((lane) => fitDock(site, edge, lane, roofY) ?? []).slice(0, 1);
	});
	return docks.sort((a, b) => score(b) - score(a));
}

function fitDock(site: TierSite, edge: number, lane: Lane, roofY: number): ShaftDock | undefined {
	const mode = site.params.shaft;
	if (mode === 'off') return;
	const wall = site.wall(edge, site.tier.shoulder);
	const { ring, next, width, tangent, outward } = wall;
	const size = SIZE[mode];
	const fitted = Math.min(size.half, width * 0.4);
	const half = Math.max(size.min, fitted);
	// Past a narrow facet a shaft only has room where both corners turn outward.
	const crowded = isReflex(ring, edge) || isReflex(ring, next);
	if (fitted < DOCK.minFit || (half > fitted && crowded)) return;
	const depth = size.depth(half);
	const { bottomY: bottom, topY } = site.tier.volume;
	const center = wall.point(lane.u, depth + DOCK.gap);
	const at: ShaftDock['at'] = (across, out, y) =>
		moved(center, tangent, across).addScaledVector(outward, out).setY(y);
	const reach = half + DOCK.clearance;
	const outs = [-depth - DOCK.clearance, depth + DOCK.clearance];
	const footprint = outs.flatMap((out) => [at(-reach, out, bottom), at(reach, out, bottom)]);
	if (!site.members.fits(footprint)) return;
	const levels = bridgeLevels(site, wall, mode === 'chimney' ? HEADROOM.flue : HEADROOM.door);
	let top = topY + 0.4;
	if (mode === 'chimney') top = roofY + Math.max(2.4, (roofY - bottom) * 0.24);
	if (mode === 'stair') top = (levels[levels.length - 1] ?? topY) + HEADROOM.stair;
	const span = [lane.u - reach / width, lane.u + reach / width] as const;
	return { ...lane, wall, span, at, half, depth, bottom, top, levels };
}

/** Storeys with a wide enough wall and headroom for a bridge. */
function bridgeLevels(site: TierSite, wall: WallEdge, headroom: number): number[] {
	const { bottomY, topY, openTop } = site.tier.volume;
	const limit = openTop && wall.y > bottomY + 1 ? wall.y : topY;
	const isWide = (y: number) => site.wall(wall.edge, y).width >= BRIDGE.minWall;
	return site.tier.storeys.slice(1, -1).filter((y) => y + headroom < limit && isWide(y));
}
