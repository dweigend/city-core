/** Assembles a deterministic, closed Monolith facade in one of three detail profiles. */

import type { FacadeLod, FacadeMesh, FacadeStats } from '../../facade/facade-types.ts';
import { roundedPartyPlanes } from '../core/brutalist-frame.ts';
import { ARRIS } from '../core/brutalist-patch.ts';
import { ringClearance, wallFrames } from '../core/brutalist-ring.ts';
import type { BrutalistTier, TierDesign } from '../core/brutalist-tier.ts';
import { brutalistStreams, finishBrutalist, outline } from '../core/brutalist-writer.ts';
import { CAP, roofDeck } from '../core/roof-deck.ts';
import { cornerReveal } from './monolith-corner.ts';
import { planMonolith } from './monolith-layout.ts';
import {
	belt,
	type Course,
	type MonolithSite,
	monolithWalls,
	perimeter
} from './monolith-walls.ts';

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

/** Closes the crown with a coping, recessed deck and roof cores, or level below another tier. */
function monolithRoof(site: MonolithSite, { cores, covered }: TierDesign): void {
	const { height, crown } = site.plan;
	const scale = Math.min(1, (height - crown) / 1.2);
	const deck = height - 0.87 * scale;
	const courses: Course[] = [{ y: crown, inset: 0 }];
	if (site.lod === 0)
		courses.push(
			{ y: crown + 0.025 * scale, inset: 0.055, style: ARRIS },
			{ y: crown + 0.115 * scale, inset: 0.055, style: ARRIS },
			{ y: crown + 0.14 * scale, inset: 0 }
		);
	courses.push({ y: height - CAP * scale, inset: 0 }, { y: height, inset: CAP, style: ARRIS });
	const parapet: Course[] = [
		{ y: height, inset: 0.46, inner: true, style: ARRIS },
		{ y: height - CAP * scale, inset: 0.54, inner: true, style: ARRIS },
		{ y: deck, inset: 0.54, inner: true }
	];
	if (!covered) courses.push(...parapet);
	for (let i = 1; i < courses.length; i++) belt(site, courses[i - 1], courses[i]);
	const last = courses[courses.length - 1];
	roofDeck(site.streams.opaque, site.frames[0], outline(perimeter(site, last)), {
		y: last.y,
		margin: last.inset * site.footprintScale * 1.3,
		heights: [3.75, 2.45].slice(0, cores)
	});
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
