/** Casts the walls as fabric-formed pillows between recessed storey windows. */

import { hashSeed } from '../../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import { type FoldBounds, foldBounds, type WallFrame } from '../core/brutalist-frame.ts';
import { PLINTH, WALL } from '../core/brutalist-patch.ts';
import { ringClearance, wallFrames } from '../core/brutalist-ring.ts';
import { type BrutalistTier, hasRecessedFoot, type TierDesign } from '../core/brutalist-tier.ts';
import type { DrumFrame } from '../core/drum-shell.ts';
import { closeCurtain, soffitRing } from '../core/fold-roof.ts';
import {
	type FoldRing,
	type FoldSite,
	type FoldStation,
	type FoldWall,
	finishFold,
	foldSite
} from '../core/fold-site.ts';
import { foldBand, foldRing } from '../core/fold-wall.ts';
import { glazingStyle } from '../core/glazing-seat.ts';
import { buildPodium } from '../core/podium.ts';
import { crossSection, hydrostaticSection, MEAN_BULGE } from './fabric-membrane.ts';
import { type FabricRows, fabricRows } from './fabric-rows.ts';
import { writeFabricWall } from './fabric-wall.ts';

/** Largest pillow depth as a share of the bay. */
const BAY_DEPTH = 0.3;
/** Fewest facets of a distant drum. */
const MIN_SECTORS = 16;

/** Builds pillows whose bellies touch the wall plane while their ties lie at the authored depth. */
export function buildFabric(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	drum?: DrumFrame
): FacadeMesh {
	const frames = drum ? [drum] : wallFrames(tier);
	const bounds = foldBounds(tier, design);
	const bays = frames.map((frame) => bayCount(frame, design));
	const slots = bays.reduce((sum, count) => sum + count, 0);
	const pillows = slots + (drum ? 0 : frames.filter(({ party }) => !party).length);
	const plan = lod === 2 ? undefined : fabricRows(bounds, design, lod, { pillows, slots });
	const walls = frames.map((frame, i) => fabricWall(frame, bays[i], design, tier.seed, plan));
	const site = foldSite(tier, walls, lod === 2 ? 1024 : 16384, lod === 2 ? 0 : slots * 64);
	const clearance = Math.min(ringClearance(frames) * 0.18, design.bay * BAY_DEPTH);
	const depth = Math.min(design.depth, clearance) * (plan ? 1 : 1 - MEAN_BULGE);
	const rings = plan
		? plan.rows.map((y) => pillowRing(site, plan, y, depth))
		: [bounds.base, bounds.head].map((y) => tieRing(site, y, depth));
	const podium = drum
		? { ground: drumPlinth(site, bounds, design, rings[0], depth), openings: 0 }
		: buildPodium(site, bounds, design, lod, { top: rings[0], inset: depth });
	let { openings } = podium;
	if (plan) for (const i of walls.keys()) openings += writeFabricWall(site, i, rings, plan, depth);
	else foldBand(site, rings, WALL, 'distant');
	const rim = soffitRing(site, rings[rings.length - 1], bounds);
	closeCurtain(site, bounds, podium.ground, rim, design, drum);
	return finishFold(site, bounds, slots, openings);
}

function bayCount({ party, circle, width }: WallFrame, { bay }: TierDesign): number {
	return party ? 0 : Math.max(circle ? MIN_SECTORS / 2 : 1, Math.round(width / bay));
}

/** Alternates pillows and window slots; a straight wall starts and ends with a pillow. */
function fabricWall(
	frame: WallFrame,
	bays: number,
	{ solid }: TierDesign,
	seed: number,
	plan: FabricRows | undefined
): FoldWall {
	const pitch = frame.width / Math.max(1, bays);
	const glass = glazingStyle(pitch, hashSeed(seed, 'fabric', frame.key));
	const end = { u: frame.width, fold: 0 };
	if (!plan) {
		const count = frame.circle ? Math.max(bays, MIN_SECTORS) : 1;
		const stations = Array.from({ length: count }, (_, i): FoldStation => {
			return { u: (i * frame.width) / count, fold: 0, opening: !frame.party };
		});
		return { frame, pitch, glass, stations: [...stations, end] };
	}
	if (frame.party) return { frame, pitch, glass, stations: [{ u: 0, fold: 0 }, end] };
	const pillows = bays + (frame.circle ? 0 : 1);
	const slot = pitch * (1.1 - solid) * 0.75;
	const width = (frame.width - bays * slot) / pillows;
	const stations = Array.from({ length: pillows }, (_, i) =>
		pillowStations(i * (width + slot), width, plan.samples, i < bays)
	).flat();
	return { frame, pitch, glass, stations: frame.circle ? [...stations, end] : stations };
}

/** Samples one pillow; `fold` holds its bulge across, and the last station starts the slot. */
function pillowStations(start: number, width: number, samples: number, slot: boolean) {
	return Array.from({ length: samples + 1 }, (_, i): FoldStation => {
		const x = i / samples;
		return { u: start + x * width, fold: crossSection(x), opening: slot && i === samples };
	});
}

function tieRing(site: FoldSite, y: number, depth: number, step = 0): FoldRing {
	return foldRing(site, { y, inset: (depth + step) / site.scale });
}

function pillowRing(site: FoldSite, { pillows }: FabricRows, y: number, depth: number): FoldRing {
	const { low, high } = pillows.find((pillow) => y <= pillow.high) ?? pillows[pillows.length - 1];
	const bulge = depth * hydrostaticSection((y - low) / (high - low));
	const relief = ({ fold }: FoldStation) => -fold * bulge;
	return foldRing(site, { y, inset: depth / site.scale, relief });
}

/** Grounds a drum on a solid plinth below the ties. */
function drumPlinth(
	site: FoldSite,
	{ base: height }: FoldBounds,
	{ base }: TierDesign,
	top: FoldRing,
	depth: number
): FoldRing {
	const finish = base === 'flush' ? WALL : PLINTH;
	const ground = tieRing(site, 0, depth, hasRecessedFoot(base) ? 0.08 : 0);
	const foot = tieRing(site, height * 0.23, depth, base === 'battered' ? 0.22 : 0);
	foldBand(site, [ground, foot, top], finish);
	return ground;
}
