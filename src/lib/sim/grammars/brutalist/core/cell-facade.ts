/** Builds a closed shell whose walls are perforated by any aperture pattern. */

import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import type { WallPattern } from '../patterns/pattern-types.ts';
import { fitApertures, MEASURED_CAPS } from './aperture-budget.ts';
import { type FoldBounds, foldBounds, type WallFrame } from './brutalist-frame.ts';
import { fitsMesh } from './brutalist-limits.ts';
import { wallFrames } from './brutalist-ring.ts';
import type { BrutalistTier, TierDesign } from './brutalist-tier.ts';
import {
	type CellFinish,
	type FacetPlan,
	hoodRise,
	recessedField,
	wallFacets,
	wallSeed,
	writeFacet
} from './cell-field.ts';
import type { DrumFrame } from './drum-shell.ts';
import { closeCurtain, curtainPlinth } from './fold-roof.ts';
import { type FoldSite, type FoldWall, finishFold, foldSite } from './fold-site.ts';
import { foldRing } from './fold-wall.ts';
import { glazingStyle } from './glazing-seat.ts';
import { buildPodium } from './podium.ts';

const MIN_SECTORS = 12;
const MAX_DISTANT_SECTORS = 32;

/** Law of one perforated system. */
interface CellFacade extends CellFinish {
	/** Successively coarser patterns, tried until all apertures fit the budget. */
	readonly patterns: readonly WallPattern[];
}

/** Seats the pattern of every free wall between a grounded base and the crown. */
export function buildCellFacade(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	law: CellFacade,
	drum?: DrumFrame
): FacadeMesh {
	const frames = drum ? [drum] : wallFrames(tier);
	const bounds = foldBounds(tier, design);
	const walls = frames.map((frame) => cellWall(frame, design.bay, tier.seed, lod));
	const bays = walls.reduce((sum, wall) => sum + bayCount(wall), 0);
	const { patterns, ...finish } = law;
	const hood = hoodRise(walls, design);
	const plan = (pattern: WallPattern, strict: boolean) => {
		const facets = walls.flatMap((_, i) =>
			wallFacets(walls, i, bounds, design, { ...finish, pattern, hood }, tier.seed, lod)
		);
		const shell = { facets: facets.length, bays };
		return fitApertures(facets, bounds, shell, design.limits, lod, strict);
	};
	let fitted = plan(patterns[0], patterns.length > 1);
	for (let i = 1; i < patterns.length && !fitted.complete; i++)
		fitted = plan(patterns[i], i < patterns.length - 1);
	const build = ({ plans, vertices }: typeof fitted) => {
		const site = foldSite(tier, walls, Math.ceil(vertices * 0.75), Math.ceil(vertices * 0.25));
		return writeShell(site, bounds, { ...design, hood }, lod, plans, drum);
	};
	const mesh = build(fitted);
	if (lod !== 1 || fitsMesh(mesh, design.limits)) return mesh;
	return thinnedMesh((cap) => build(fitted.thinned(cap)), design) ?? mesh;
}

/** Drops holes until a mesh fits that the estimate let through; LOD 2 would drop the slab bands. */
function thinnedMesh(
	build: (cap: number) => FacadeMesh,
	{ limits }: TierDesign
): FacadeMesh | undefined {
	for (const cap of MEASURED_CAPS) {
		const mesh = build(cap);
		if (fitsMesh(mesh, limits)) return mesh;
	}
}

/** Writes the ground, the perforated walls and the crown around the planned panes. */
function writeShell(
	site: FoldSite,
	bounds: FoldBounds,
	design: TierDesign & { readonly hood: number },
	lod: FacadeLod,
	plans: readonly FacetPlan[],
	drum?: DrumFrame
): FacadeMesh {
	const foot = foldRing(site, { y: bounds.base });
	const top = foldRing(site, { y: bounds.head });
	const { ground, openings } = drum
		? { ground: curtainPlinth(site, bounds, design.base, lod)[0], openings: 0 }
		: buildPodium(site, bounds, design, lod, { top: foot, inset: 0 });
	const [low, high] = recessedField(site, bounds, foot, top, design.hood);
	for (const plan of plans) writeFacet(site, plan, low, high, lod);
	closeCurtain(site, bounds, ground, top, design, drum);
	const bays = site.walls.reduce((sum, wall) => sum + bayCount(wall), 0);
	return finishFold(site, bounds, bays, openings + plans.flatMap(({ panes }) => panes).length);
}

function cellWall(frame: WallFrame, bay: number, seed: number, lod: FacadeLod): FoldWall {
	const bays = Math.max(1, Math.round(frame.width / bay));
	const pitch = frame.width / bays;
	let sectors = frame.circle ? bays * Math.ceil(MIN_SECTORS / bays) : 1;
	if (lod === 2) while (sectors > MAX_DISTANT_SECTORS) sectors = Math.ceil(sectors / 2);
	const stations = Array.from({ length: sectors + 1 }, (_, i) => ({
		u: i === sectors ? frame.width : (i * frame.width) / sectors,
		fold: 0
	}));
	return { frame, stations, pitch, glass: glazingStyle(pitch, wallSeed(seed, frame)) };
}

function bayCount({ frame, pitch }: FoldWall): number {
	return frame.party ? 0 : Math.round(frame.width / pitch);
}
