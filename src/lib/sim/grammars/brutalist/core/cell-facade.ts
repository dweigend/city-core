/** Builds a closed shell whose walls are perforated by any aperture pattern. */

import { hashSeed } from '../../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import type { PatternChart, WallPattern } from '../patterns/pattern-types.ts';
import {
	type ApertureField,
	type FittedField,
	fitApertures,
	MEASURED_CAPS
} from './aperture-budget.ts';
import { writeAperturePanel } from './aperture-panel.ts';
import { type FoldBounds, foldBounds, type WallFrame } from './brutalist-frame.ts';
import { fitsMesh } from './brutalist-limits.ts';
import { voidSpan, wallFrames } from './brutalist-ring.ts';
import type { BrutalistTier, TierDesign } from './brutalist-tier.ts';
import { type DrumFrame, facetPoint } from './drum-shell.ts';
import { closeCurtain, curtainPlinth } from './fold-roof.ts';
import { type FoldRing, type FoldSite, type FoldWall, finishFold, foldSite } from './fold-site.ts';
import { foldRing } from './fold-wall.ts';
import { glazingStyle } from './glazing-seat.ts';
import { buildPodium } from './podium.ts';
import { chordHoles, clippedHoles } from './ring-clip.ts';

/** Solid margins at the wall ends and at the base and crown, in meters. */
const CORNER_MARGIN = 0.45;
const COURSE_MARGIN = 0.25;
const MIN_SECTORS = 12;
const MAX_DISTANT_SECTORS = 32;

/** Law of one perforated system. */
interface CellFacade extends CellFinish {
	/** Successively coarser patterns, tried until all apertures fit the budget. */
	readonly patterns: readonly WallPattern[];
}

interface CellFinish {
	readonly blind?: boolean;
	readonly mullion?: number;
	/** Drop drum chord slivers below the ribbed-cell minimum span. */
	readonly dropSlivers?: boolean;
}

/** One planar part of a wall: the whole straight wall, or one chord of a drum. */
interface Facet extends ApertureField {
	readonly wall: number;
	readonly index: number;
}
type FacetPlan = Facet & FittedField;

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
	const plan = (pattern: WallPattern, strict: boolean) => {
		const facets = walls.flatMap((_, i) =>
			wallFacets(walls, i, bounds, design, { ...finish, pattern }, tier.seed, lod)
		);
		const shell = { facets: facets.length, bays };
		return fitApertures(facets, bounds, shell, design.limits, lod, strict);
	};
	let fitted = plan(patterns[0], patterns.length > 1);
	for (let i = 1; i < patterns.length && !fitted.complete; i++)
		fitted = plan(patterns[i], i < patterns.length - 1);
	const build = ({ plans, vertices }: typeof fitted) => {
		const site = foldSite(tier, walls, Math.ceil(vertices * 0.75), Math.ceil(vertices * 0.25));
		return writeShell(site, bounds, design, lod, plans, drum);
	};
	const mesh = build(fitted);
	if (lod !== 1 || fitsMesh(mesh, design.limits)) return mesh;
	// The estimate cannot rule out every overrun, and LOD 2 would drop the slab bands.
	for (const cap of MEASURED_CAPS) {
		const thinned = build(fitted.thinned(cap));
		if (fitsMesh(thinned, design.limits)) return thinned;
	}
	return mesh;
}

/** Writes the ground, the perforated walls and the crown around the planned panes. */
function writeShell(
	site: FoldSite,
	bounds: FoldBounds,
	design: TierDesign,
	lod: FacadeLod,
	plans: readonly FacetPlan[],
	drum?: DrumFrame
): FacadeMesh {
	const foot = foldRing(site, { y: bounds.base });
	const top = foldRing(site, { y: bounds.head });
	const { ground, openings } = drum
		? { ground: curtainPlinth(site, bounds, design.base, lod)[0], openings: 0 }
		: buildPodium(site, bounds, design, lod, { top: foot, inset: 0 });
	for (const plan of plans) writeFacet(site, plan, foot, top, lod);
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

function wallSeed(seed: number, { key }: WallFrame): number {
	return hashSeed(seed, 'cell-facade', key);
}

function bayCount({ frame, pitch }: FoldWall): number {
	return frame.party ? 0 : Math.round(frame.width / pitch);
}

function wallFacets(
	walls: readonly FoldWall[],
	wall: number,
	bounds: FoldBounds,
	design: TierDesign,
	{ pattern, blind = false, mullion, dropSlivers = false }: CellFinish & { pattern: WallPattern },
	seed: number,
	lod: FacadeLod
): Facet[] {
	const { frame, stations } = walls[wall];
	const { width, clearance, party } = frame;
	const periodic = frame.circle !== undefined;
	const depth = Math.min(design.depth, clearance * 0.18, width * 0.19);
	const chart = patternChart(walls, wall, bounds, depth, seed, lod);
	const open = !party && chart.right > chart.left && chart.high > chart.low;
	const rings = open ? pattern(chart, design) : [];
	return stations.slice(1).map(({ u }, index) => {
		const from = stations[index].u;
		// Chords of a drum meet in a solid mullion.
		const edge = periodic ? Math.min(0.06, (u - from) * 0.055) : 0;
		const field = {
			...chart,
			left: Math.max(chart.left, from + edge),
			right: Math.min(chart.right, u - edge)
		};
		const clip = periodic && dropSlivers ? chordHoles : clippedHoles;
		const holes = rings.flatMap((ring) => clip(ring, field));
		return { wall, index, depth, holes, mullion, blind, splay: design.splay };
	});
}

function writeFacet(
	{ streams, walls }: FoldSite,
	{ wall, index, panes, depth }: FacetPlan,
	foot: FoldRing,
	top: FoldRing,
	lod: FacadeLod
): void {
	const { frame, stations, glass } = walls[wall];
	const low = foot[wall];
	const high = top[wall];
	const outer = [low[index], low[index + 1], high[index + 1], high[index]];
	const point = facetPoint(frame, stations[index].u, stations[index + 1].u, 0);
	writeAperturePanel(streams, outer, panes, point, { depth, glass }, lod === 2);
}

function patternChart(
	walls: readonly FoldWall[],
	wall: number,
	{ base, head, floor, datum }: FoldBounds,
	depth: number,
	seed: number,
	lod: FacadeLod
): PatternChart {
	const { frame } = walls[wall];
	const { width } = frame;
	const periodic = frame.circle !== undefined;
	const frames = walls.map((item) => item.frame);
	const [first, last] = periodic ? [0, width] : voidSpan(frames, wall, depth);
	const margin = periodic ? 0 : CORNER_MARGIN;
	return {
		width,
		periodic,
		floor,
		datum,
		lod,
		left: Math.max(margin, first),
		right: Math.min(width - margin, last),
		low: base + COURSE_MARGIN,
		high: head - COURSE_MARGIN,
		seed: wallSeed(seed, frame)
	};
}
