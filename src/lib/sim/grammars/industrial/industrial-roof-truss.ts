/** Roof trusses and crane gantries: rings on flat decks and collars around a tapered top. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import { mitreOffset, ringMeanRadius } from '../../envelope/ring-mitre.ts';
import { sampleProfileRing } from '../../envelope/volume-profile.ts';
import { claimRun, type TierComponents } from './industrial-bands.ts';
import type { IndustrialMembers } from './industrial-members.ts';
import { type RingRun, ringTruss } from './industrial-ring-truss.ts';
import { parapetRise } from './industrial-roof.ts';
import { atHeight, section, UP, type WallEdge } from './industrial-sections.ts';
import { bayCount, edgeWidth, groupedBays, type TierLattice, turn } from './industrial-topology.ts';
import { TRUSS, warrenTruss } from './industrial-warren-truss.ts';

type RoofMode = 'roof-truss' | 'gantry';

/** Bottom chord above the deck and height of a roof truss and of a crane truss in meters. */
const FRAME_RISE = 1.55;
const FRAME_HEIGHT = { 'roof-truss': 1.24, gantry: 0.88 } as const;
/** Chord axis from the wall face on a flat deck and around a tapered top. */
const DECK_REACH = { 'roof-truss': -0.52, gantry: 1.35 } as const;
const COLLAR_REACH = { 'roof-truss': 0.6, gantry: 1.2 } as const;
/** Mean radius of a collar's section as shares of the widest one, in order of preference. */
const COLLAR_SHARES = [0.45, 0.35, 0.55, 0.65] as const;
/** Smallest deck radius that carries a ring, and narrowest panel of its webs. */
const MIN_DECK_RADIUS = 1.4;
const MIN_PANEL = 1.2;
const LEG = 0.2;
/** Parapet post axis behind the wall face. */
const GANTRY_POST = -0.155;
/** Inset of a separate gantry, its gap to a neighbor at an inner corner and its shortest length. */
const FRAME_INSET = 0.17;
const GANTRY_CLEARANCE = 0.4;
const MIN_GANTRY = 1;
/** Sides from which a deck counts as round and gets one continuous crane ring. */
const ROUND_SIDES = 8;

/** Tops out the highest tier. Tapered tiers without a deck carry a collar below their apex. */
export function emitRoofTruss(context: TierComponents, mode: RoofMode, bayWidth: number): void {
	const { tier, occupancy } = context;
	const { topY, openTop, tierIndex } = tier.volume;
	if (openTop) {
		emitCollar(context, mode, bayWidth);
		return;
	}
	if (ringMeanRadius(section(tier, 0, topY).ring) < MIN_DECK_RADIUS) return;
	const [near, far] = mode === 'gantry' ? [-0.3, 1.6] : [-0.8, -0.05];
	const band = { bottom: topY + parapetRise(tier) - 0.1, top: topY + 3.2, near, far };
	const edges = tier.edgeRoles.flatMap((_, edge) =>
		occupancy.claimBands(tierIndex, edge, [band]) ? [edge] : []
	);
	const round = tier.reference.length >= ROUND_SIDES;
	if (mode === 'gantry' && !round) {
		for (const edge of edges) gantryBay(context, section(tier, edge, topY));
		return;
	}
	const deck = mode === 'gantry' ? undefined : topY;
	const run = { ...frame(tier, mode, topY + FRAME_RISE, bayWidth), storeys: [new Set(edges)] };
	ringTruss(context, { ...run, reach: DECK_REACH[mode], ties: 'none', deck });
	if (mode === 'gantry') craneBrackets(context, new Set(edges));
}

/** Chord levels, panels and tone shared by deck rings and collars. */
function frame(
	tier: TierLattice,
	mode: RoofMode,
	bottom: number,
	bayWidth: number
): Pick<RingRun, 'levels' | 'panels' | 'tone'> {
	return {
		levels: [bottom, bottom + FRAME_HEIGHT[mode]],
		panels: (edge, width) =>
			groupedBays(bayCount(edgeWidth(tier.reference, edge), bayWidth), width, MIN_PANEL),
		tone: mode === 'gantry' ? 'accent' : 'metal'
	};
}

/** Wall-tied ring around a pyramid, cone or dome at the first free elevation. */
function emitCollar(context: TierComponents, mode: RoofMode, bayWidth: number): void {
	const { tier } = context;
	const [reach, height] = [COLLAR_REACH[mode], FRAME_HEIGHT[mode]];
	const levels = COLLAR_SHARES.map((share) => sectionElevation(tier, share)).filter(
		(y) => y > tier.volume.bottomY + 1 && y + height < tier.volume.topY - 0.3
	);
	const run = claimRun(context, levels, (y) => ({
		bottom: y - 0.1,
		top: y + height + 0.1,
		near: 0,
		far: reach + 0.2
	}));
	if (!run) return;
	const shape = frame(tier, mode, run.y, bayWidth);
	ringTruss(context, { ...shape, storeys: [run.edges], reach, ties: 'all' });
}

/** Elevation above the shoulder where the tier narrows to a share of its widest radius. */
function sectionElevation({ profile, reference, volume }: TierLattice, share: number): number {
	const target = ringMeanRadius(reference) * share;
	let low = profile.find(({ ring }) => ring === reference)?.y ?? volume.bottomY;
	let high = volume.topY;
	for (let i = 0; i < 16; i++) {
		const y = (low + high) / 2;
		if (ringMeanRadius(sampleProfileRing(profile, y)) >= target) low = y;
		else high = y;
	}
	return low;
}

/** Cantilevers below a round crane ring, one on every corner between two claimed edges. */
function craneBrackets({ tier, members }: TierComponents, edges: ReadonlySet<number>): void {
	const { topY } = tier.volume;
	const { ring } = section(tier, 0, topY);
	for (const edge of edges) {
		if (!edges.has((edge + ring.length - 1) % ring.length)) continue;
		const at = (offset: number, rise: number) =>
			atHeight(mitreOffset(ring, edge, offset), topY + rise);
		const side = at(1, 0).sub(at(0, 0)).cross(UP).normalize();
		emitCantilever(members, at, side, parapetRise(tier));
	}
}

/** One crane truss in front of a straight wall, carried by a cantilever at both ends. */
function gantryBay({ tier, members }: TierComponents, wall: WallEdge): void {
	const [first, last] = gantryAxes(wall);
	if ((last - first) * wall.width < MIN_GANTRY) return;
	const heads = [first, last].map((u) =>
		wall.point(u, DECK_REACH.gantry).addScaledVector(UP, FRAME_RISE)
	);
	warrenTruss(members, heads[0], heads[1], FRAME_HEIGHT.gantry, true);
	for (const u of [first, last]) {
		const at = (offset: number, rise: number) => wall.point(u, offset).addScaledVector(UP, rise);
		emitCantilever(members, at, wall.tangent, parapetRise(tier));
	}
}

/** Upright post on the parapet, a beam out to the crane truss and a knee brace between them. */
function emitCantilever(
	members: IndustrialMembers,
	at: (offset: number, rise: number) => Vector3,
	side: Vector3,
	parapet: number
): void {
	const beam = FRAME_RISE - TRUSS.chord / 2 - LEG / 2;
	const reach = DECK_REACH.gantry;
	members.box(at(GANTRY_POST - LEG / 2, beam), at(reach + LEG / 2, beam), UP, [LEG, LEG]);
	members.box(at(GANTRY_POST, parapet), at(GANTRY_POST, beam - LEG / 2), side, [LEG, LEG]);
	if (members.lod !== 0) return;
	const knee = at(GANTRY_POST + LEG / 2, parapet + 0.15);
	members.box(knee, at(reach * 0.6, beam - LEG / 2), side, [0.1, 0.1]);
}

/** Truss ends in edge fractions, held back from inner corners where neighboring gantries meet. */
function gantryAxes({ ring, edge, next, width }: WallEdge): readonly [number, number] {
	const count = ring.length;
	const setback = Math.max(FRAME_INSET, (DECK_REACH.gantry + GANTRY_CLEARANCE) / width);
	const inset = (corner: number) => {
		const [before, after] = [ring[(corner + count - 1) % count], ring[(corner + 1) % count]];
		return turn(before, ring[corner], after) > 0 ? setback : FRAME_INSET;
	};
	return [inset(edge), 1 - inset(next)];
}
