/** Exterior trusses of one tier: belts, exoskeletons, roof rings, collars and crane gantries. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import { ringMeanRadius } from '../../envelope/ring-mitre.ts';
import { parapetRise } from './industrial-roof.ts';
import { UP, type WallEdge } from './industrial-sections.ts';
import type { TierSite } from './industrial-tier-site.ts';
import { isReflex } from './industrial-topology.ts';
import { straightTruss, TRUSS } from './industrial-truss-frame.ts';
import { RingTruss } from './industrial-truss-ring.ts';

/** Reach and height of a belt truss, its target panel and narrowest wall in meters. */
const BELT = { reach: 1.15, rise: 1.12, panel: 1.6, minWall: 2.4 } as const;
/** Reach and narrowest wall of an exoskeleton in meters. */
const EXOSKELETON = { reach: 0.93, minWall: 0.8 } as const;

/** Chord axes off the wall on decks and tapered tops, truss height and reserved deck band. */
const OVERHEAD = {
	'roof-truss': { deck: -0.52, collar: 0.6, height: 1.24, near: -0.8, far: -0.05, tone: 'metal' },
	gantry: { deck: 1.35, collar: 1.2, height: 0.88, near: -0.3, far: 1.6, tone: 'accent' }
} as const;
type OverheadMode = keyof typeof OVERHEAD;
/** Position off a wall face and above the deck in meters. */
type Placement = (out: number, rise: number) => Vector3;
/** Bottom chord above the deck in meters. */
const FRAME_RISE = 1.55;
/** Mean radius of a collar's section as shares of the widest one, in order of preference. */
const COLLAR_SHARES = [0.45, 0.35, 0.55, 0.65] as const;
/** Smallest deck radius that carries a ring in meters. */
const MIN_DECK_RADIUS = 1.4;
/** Sides from which a deck counts as round and gets one continuous crane ring. */
const ROUND_SIDES = 8;
/** Section of a cantilever and of its knee brace, and the parapet post axis off the wall face. */
const LEG = { size: 0.2, knee: [0.1, 0.1], post: -0.155 } as const;
/** Inset of a separate gantry, its gap to a neighbor at an inner corner and its shortest length. */
const GANTRY = { inset: 0.17, clearance: 0.4, minLength: 1 } as const;

/** Emits the authored truss on the lowest tier with room, or overhead modes on the highest. */
export function emitTruss(sites: readonly TierSite[], catwalk: number | undefined): void {
	const top = sites[sites.length - 1];
	const { truss } = top.params;
	if (truss === 'off' || top.members.lod === 2) return;
	if (truss === 'belt') sites.some((site) => emitBelt(site, catwalk));
	else if (truss === 'exoskeleton') sites.some(emitExoskeleton);
	else if (top.tier.volume.openTop) emitCollar(top, truss);
	else emitDeckTruss(top, truss);
}

/** One truss storey at the far end of the tier from a catwalk, centered on the bay axes. */
function emitBelt(site: TierSite, catwalk = -Infinity): boolean {
	const { reach, rise, panel, minWall } = BELT;
	const { bottomY, topY } = site.tier.volume;
	const extent = { near: 0, far: reach + 0.23 };
	const band = (y: number) => ({ ...extent, bottom: y - 0.08, top: y + rise + 0.2 });
	const floors = site.preferredLevels(catwalk > (bottomY + topY) / 2 ? 0 : 1);
	const run = site.claimRun(floors, band, minWall) ?? site.claimRun(floors, band);
	if (!run) return false;
	const panels = (edge: number, width: number) => {
		const bays = site.bays(edge, width, panel);
		return bays * Math.max(1, Math.round(width / bays / panel));
	};
	const levels = [run.y + TRUSS.chord / 2, run.y + rise];
	new RingTruss(site, { storeys: [run.edges], levels, reach, panels, ties: 'lowest' }).emit();
	return true;
}

/** Claims every storey on its own, so a catwalk or canopy only opens the frame where it stands. */
function emitExoskeleton(site: TierSite): boolean {
	const { reach, minWall } = EXOSKELETON;
	const { storeys: floors, volume } = site.tier;
	const storeys = floors.slice(1).map((top, i) => {
		const band = { bottom: floors[i], top, near: 0, far: reach + 0.19 };
		const isWide = (edge: number) =>
			site.wall(edge, floors[i]).width >= minWall && site.wall(edge, top).width >= minWall;
		return new Set([...site.open].filter((edge) => isWide(edge) && site.claim(edge, band)));
	});
	if (!storeys.some(({ size }) => size > 0)) return false;
	const half = TRUSS.chord / 2;
	const [lowest, highest] = [volume.bottomY + half, volume.topY - half];
	const levels = floors.map((y) => Math.min(highest, Math.max(lowest, y)));
	new RingTruss(site, { storeys, levels, reach, ties: 'all' }).emit();
	return true;
}

/** Wall-tied ring around a pyramid, cone or dome at the first free elevation. */
function emitCollar(site: TierSite, mode: OverheadMode): void {
	const { collar: reach, height, tone } = OVERHEAD[mode];
	const { bottomY, topY } = site.tier.volume;
	const elevations = COLLAR_SHARES.map((share) => site.tier.narrowed(share));
	const free = elevations.filter((y) => y > bottomY + 1 && y + height < topY - 0.3);
	const extent = { near: 0, far: reach + 0.2 };
	const band = (y: number) => ({ ...extent, bottom: y - 0.1, top: y + height + 0.1 });
	const run = site.claimRun(free, band);
	if (!run) return;
	const levels = [run.y, run.y + height];
	new RingTruss(site, { levels, storeys: [run.edges], reach, ties: 'all', tone }).emit();
}

/** Ring on the highest flat deck, or separate gantries in front of its straight walls. */
function emitDeckTruss(site: TierSite, mode: OverheadMode): void {
	const { tier, open } = site;
	const { topY } = tier.volume;
	if (ringMeanRadius(site.wall(0, topY).ring) < MIN_DECK_RADIUS) return;
	const { deck: reach, height, near, far, tone } = OVERHEAD[mode];
	const band = { bottom: topY + parapetRise(tier) - 0.1, top: topY + 3.2, near, far };
	const edges = new Set([...open].filter((edge) => site.claim(edge, band)));
	const cranes = mode === 'gantry' ? [...edges].map((edge) => site.wall(edge, topY)) : [];
	if (mode === 'gantry' && tier.reference.length < ROUND_SIDES) {
		for (const wall of cranes) emitGantry(site, wall);
		return;
	}
	const levels = [topY + FRAME_RISE, topY + FRAME_RISE + height];
	const deck = mode === 'gantry' ? undefined : topY;
	new RingTruss(site, { levels, storeys: [edges], reach, ties: 'none', deck, tone }).emit();
	for (const wall of cranes.filter(({ previous }) => edges.has(previous))) {
		const at = (out: number, rise: number) => wall.mitre(0, out).setY(topY + rise);
		const side = at(1, 0).sub(at(0, 0)).cross(UP).normalize();
		emitCantilever(site, at, side);
	}
}

/** One crane truss in front of a straight wall, carried by a cantilever at both ends. */
function emitGantry(site: TierSite, wall: WallEdge): void {
	const { ring, edge, next, width, tangent } = wall;
	const { deck: reach, height, tone } = OVERHEAD.gantry;
	// Neighboring gantries meet at inner corners, so they hold back there.
	const setback = Math.max(GANTRY.inset, (reach + GANTRY.clearance) / width);
	const inset = (corner: number) => (isReflex(ring, corner) ? setback : GANTRY.inset);
	const [first, last] = [inset(edge), 1 - inset(next)];
	if ((last - first) * width < GANTRY.minLength) return;
	const heads = [first, last].map((u) => wall.point(u, reach, FRAME_RISE));
	straightTruss(site, [heads[0], heads[1]], height, tone);
	for (const u of [first, last]) {
		const at = (out: number, rise: number) => wall.point(u, out, rise);
		emitCantilever(site, at, tangent);
	}
}

/** Upright post on the parapet, a beam out to the crane truss and a knee brace between them. */
function emitCantilever({ members, tier }: TierSite, at: Placement, side: Vector3): void {
	const parapet = parapetRise(tier);
	const { post, knee } = LEG;
	const half = LEG.size / 2;
	const beam = FRAME_RISE - TRUSS.chord / 2 - half;
	const reach = OVERHEAD.gantry.deck;
	const size = [LEG.size, LEG.size] as const;
	members.box(at(post - half, beam), at(reach + half, beam), UP, size);
	members.box(at(post, parapet), at(post, beam - half), side, size);
	if (members.lod !== 0) return;
	members.box(at(post + half, parapet + 0.15), at(reach * 0.6, beam - half), side, knee);
}
