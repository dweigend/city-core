/** Builds a closed shell whose walls are perforated by any aperture pattern. */

import type { Vector2 } from 'three/src/math/Vector2.js';
import { hashSeed } from '../../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import { type ChartRect, type FoldBounds, foldBounds, type WallFrame } from '../brutalist-frame.ts';
import { voidSpan, wallFrames } from '../brutalist-ring.ts';
import type { BrutalistTier, TierDesign } from '../brutalist-tier.ts';
import { type DrumFrame, facetPoint } from '../drum-shell.ts';
import { closeCurtain, curtainPlinth, finishFold, foldSite } from '../fold-roof.ts';
import { type FoldRing, type FoldSite, type FoldWall, foldRing } from '../fold-wall.ts';
import { glazingStyle } from '../monolith-reveal.ts';
import type { PatternChart, WallPattern } from '../patterns/pattern-types.ts';
import { type ApertureField, type FittedField, fitApertures } from './aperture-budget.ts';
import { writeAperturePanel } from './aperture-panel.ts';
import { castableHole, clipAxis } from './planar-holes.ts';
import { buildPodium } from './podium.ts';

/** Solid margins at the wall ends and at the base and crown, in meters. */
const CORNER_MARGIN = 0.45;
const COURSE_MARGIN = 0.25;
const MIN_SECTORS = 12;
const MAX_DISTANT_SECTORS = 32;

/** Law of one perforated system. */
export interface CellFacade {
	readonly pattern: WallPattern;
	/** The same law with fewer, larger cells, tried in order while the mesh budget is exceeded. */
	readonly coarser?: readonly WallPattern[];
	/** Selects apertures that end in a concrete back instead of glass; by default none. */
	readonly blind?: (hole: readonly Vector2[], chart: PatternChart) => boolean;
	/** Mullion spacing in meters; `Infinity` leaves the panes undivided. */
	readonly mullion?: number;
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
	const plan = (pattern: WallPattern, strict: boolean) => {
		const rule = { ...law, pattern };
		const facets = walls.flatMap((_, i) =>
			wallFacets(walls, i, bounds, design, rule, tier.seed, lod)
		);
		const shell = { facets: facets.length, bays };
		return fitApertures(facets, bounds, shell, design.limits, lod, strict);
	};
	const patterns = [law.pattern, ...(law.coarser ?? [])];
	let fitted = plan(patterns[0], patterns.length > 1);
	for (let i = 1; i < patterns.length && !fitted.complete; i++)
		fitted = plan(patterns[i], i < patterns.length - 1);
	const { plans, vertices } = fitted;
	const site = foldSite(tier, walls, Math.ceil(vertices * 0.75), Math.ceil(vertices * 0.25));
	const foot = foldRing(site, { y: bounds.base });
	const top = foldRing(site, { y: bounds.head });
	const { ground, openings } = drum
		? { ground: curtainPlinth(site, bounds, design.base, lod)[0], openings: 0 }
		: buildPodium(site, bounds, design, lod, { top: foot, inset: 0 });
	for (const plan of plans) writeFacet(site, plan, foot, top, lod);
	closeCurtain(site, bounds, ground, top, design, drum);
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
	{ base, head, floor, datum }: FoldBounds,
	design: TierDesign,
	{ pattern, blind, mullion }: CellFacade,
	seed: number,
	lod: FacadeLod
): Facet[] {
	const { frame, stations } = walls[wall];
	const { width, clearance, party } = frame;
	const periodic = frame.circle !== undefined;
	const depth = Math.min(design.depth, clearance * 0.18, width * 0.19);
	const frames = walls.map((item) => item.frame);
	const [first, last] = periodic ? [0, width] : voidSpan(frames, wall, depth);
	const margin = periodic ? 0 : CORNER_MARGIN;
	const chart: PatternChart = {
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
		const holes = rings
			.map((ring) => clippedHole(ring, field))
			.filter((hole) => hole !== undefined);
		return { wall, index, depth, holes, mullion, blind: (hole) => blind?.(hole, chart) ?? false };
	});
}

/** Part of a convex aperture inside a field, unless it is too small to cast. */
export function clippedHole(ring: readonly Vector2[], field: ChartRect): Vector2[] | undefined {
	const { left, right, low, high } = field;
	const sides = clipAxis(clipAxis(ring, 'x', left, 1), 'x', right, -1);
	return castableHole(clipAxis(clipAxis(sides, 'y', low, 1), 'y', high, -1));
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
