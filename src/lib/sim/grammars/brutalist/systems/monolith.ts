/** Assembles a deterministic, closed Monolith facade in one of three detail profiles. */

import type { FacadeLod, FacadeMesh, FacadeStats } from '../../facade/facade-types.ts';
import { roundedPartyPlanes } from '../core/brutalist-frame.ts';
import { ringClearance, wallFrames } from '../core/brutalist-ring.ts';
import type { BrutalistTier, TierDesign } from '../core/brutalist-tier.ts';
import { brutalistStreams, finishBrutalist } from '../core/brutalist-writer.ts';
import { cornerReveal } from './monolith-corner.ts';
import { planMonolith } from './monolith-layout.ts';
import { monolithRoof } from './monolith-roof.ts';
import { type MonolithSite, monolithWalls } from './monolith-walls.ts';

const OPAQUE_PER_WALL = [260, 145, 95] as const;
const GLASS_PER_WALL = [130, 20, 12] as const;
/** Builds watertight concrete and optical glazing from the authored volume and design. */
export function buildMonolith(tier: BrutalistTier, design: TierDesign, lod: FacadeLod): FacadeMesh {
	const frames = wallFrames(tier);
	const {
		volume: { bottomY, topY },
		datum,
		floorHeight,
		seed
	} = tier;
	const height = topY - bottomY;
	const plan = planMonolith(frames, height, floorHeight, datum - bottomY, design, seed, lod);
	const party = roundedPartyPlanes(frames);
	const streams = brutalistStreams(
		tier,
		160 + OPAQUE_PER_WALL[lod] * frames.length,
		16 + GLASS_PER_WALL[lod] * frames.length,
		party
	);
	const footprintScale = Math.min(1, ringClearance(frames) / 2.5);
	const site = { frames, plan, streams, lod, footprintScale };
	monolithWalls(site, design.base);
	cornerReveal(streams, frames, plan, lod);
	monolithRoof(site, design);
	return finishBrutalist(streams, count(site));
}

function count({ frames, plan }: MonolithSite): Omit<FacadeStats, 'vertices' | 'triangles'> {
	const walls = frames.filter(({ party }) => !party).length;
	return {
		walls,
		bays: plan.walls.reduce((sum, wall) => sum + wall.bays, 0),
		floors: walls * Math.floor(plan.height / plan.floor),
		openings: plan.walls.reduce(
			(sum, wall) => sum + wall.body.length + wall.ground.length,
			Number(!!plan.corner)
		)
	};
}
