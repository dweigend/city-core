/** Plans and writes the perforated field of a wall, recessed behind its hoods where they rise. */

import { hashSeed } from '../../../seeded-random.ts';
import type { FacadeLod } from '../../facade/facade-types.ts';
import type { PatternChart, WallPattern } from '../patterns/pattern-types.ts';
import type { ApertureField, FittedField } from './aperture-budget.ts';
import { type PanelPoint, writeAperturePanel } from './aperture-panel.ts';
import type { FoldBounds, WallFrame } from './brutalist-frame.ts';
import { voidSpan } from './brutalist-ring.ts';
import type { TierDesign } from './brutalist-tier.ts';
import { facetPoint } from './drum-shell.ts';
import type { FoldRing, FoldSite, FoldWall } from './fold-site.ts';
import { foldBand, foldRing } from './fold-wall.ts';
import { chordHoles, clippedHoles } from './ring-clip.ts';

/** Solid margins at the wall ends and at the base and crown, in meters. */
const CORNER_MARGIN = 0.45;
const COURSE_MARGIN = 0.25;
/** Height in meters of the sloped ledges that lead into a recessed field. */
const LEDGE = 0.12;
/** Share of the reveal depth by which the steepest hoods stand in front of their field. */
const HOOD_SHARE = 0.6;
/** Target distance in meters between the uprights of a lattice; the glass shader shares it. */
const LIGHT_WIDTH = 1.2;

/** Glazing and backing of one perforated system. */
export interface CellFinish {
	readonly blind?: boolean;
	readonly mullion?: number;
	/** Divides the glass by a fine lattice on the light grid of each bay. */
	readonly lattice?: boolean;
	/** Drop drum chord slivers below the ribbed-cell minimum span. */
	readonly dropSlivers?: boolean;
}

/** Law of the apertures in one field, whose hoods rise by `hood` meters. */
interface FieldLaw extends CellFinish {
	readonly pattern: WallPattern;
	readonly hood: number;
}

/** One planar part of a wall: the whole straight wall, or one chord of a drum. */
export interface Facet extends ApertureField {
	readonly wall: number;
	readonly index: number;
}
/** The same part with the panes that fit the budget. */
export type FacetPlan = Facet & FittedField;

/** Height in meters of the hoods, which every free wall has room for; zero without any. */
export function hoodRise(walls: readonly FoldWall[], design: TierDesign): number {
	const depths = walls
		.filter(({ frame }) => !frame.party)
		.map(({ frame }) => revealDepth(frame, design.depth));
	return Math.max(0, -design.splay) * HOOD_SHARE * Math.min(design.depth, ...depths);
}

/** Sets the perforated field back, so that its hoods end at the wall plane; returns its two edges. */
export function recessedField(
	site: FoldSite,
	{ base, head }: FoldBounds,
	foot: FoldRing,
	top: FoldRing,
	hood: number
): readonly [low: FoldRing, high: FoldRing] {
	if (!hood) return [foot, top];
	const inset = hood / site.scale;
	const low = foldRing(site, { y: base + LEDGE, inset });
	const high = foldRing(site, { y: head - LEDGE, inset });
	foldBand(site, [foot, low]);
	foldBand(site, [high, top]);
	return [low, high];
}

/** Stable seed of one wall (A6). */
export function wallSeed(seed: number, { key }: WallFrame): number {
	return hashSeed(seed, 'cell-facade', key);
}

/** Clips the pattern of one wall to its planar parts and seats their glass. */
export function wallFacets(
	walls: readonly FoldWall[],
	wall: number,
	bounds: FoldBounds,
	design: TierDesign,
	{ pattern, blind = false, dropSlivers = false, hood, ...glazing }: FieldLaw,
	seed: number,
	lod: FacadeLod
): Facet[] {
	const { frame, stations, pitch } = walls[wall];
	const periodic = frame.circle !== undefined;
	const reveal = revealDepth(frame, design.depth);
	const chart = patternChart(walls, wall, bounds, { reveal, hood }, seed, lod);
	const { lattice } = glazing;
	const mullion = lattice ? latticePitch(pitch) : glazing.mullion;
	const seat = { depth: reveal - hood, hood, splay: Math.max(0, design.splay), mullion, lattice };
	const open = !frame.party && chart.right > chart.left && chart.high > chart.low;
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
		return { wall, index, holes, blind, ...seat };
	});
}

/** Writes one planar part of a field between its lower and upper edge. */
export function writeFacet(
	{ streams, walls }: FoldSite,
	{ wall, index, panes, depth, hood }: FacetPlan,
	foot: FoldRing,
	top: FoldRing,
	lod: FacadeLod
): void {
	const { frame, stations, glass } = walls[wall];
	const low = foot[wall];
	const high = top[wall];
	const outer = [low[index], low[index + 1], high[index + 1], high[index]];
	const plane = facetPoint(frame, stations[index].u, stations[index + 1].u, 0);
	const point: PanelPoint = (station, inward) => plane(station, hood + inward);
	writeAperturePanel(streams, outer, panes, point, { depth, glass }, lod === 2);
}

/** Spacing of lattice bars; every second one lies on a light boundary of the glass shader. */
function latticePitch(bay: number): number {
	return bay / Math.max(1, Math.round(bay / LIGHT_WIDTH)) / 2;
}

/** Depth of the glass behind the wall plane in meters. */
function revealDepth({ clearance, width }: WallFrame, depth: number): number {
	return Math.min(depth, clearance * 0.18, width * 0.19);
}

function patternChart(
	walls: readonly FoldWall[],
	wall: number,
	{ base, head, floor, datum }: FoldBounds,
	{ reveal, hood }: { readonly reveal: number; readonly hood: number },
	seed: number,
	lod: FacadeLod
): PatternChart {
	const { frame } = walls[wall];
	const { width } = frame;
	const periodic = frame.circle !== undefined;
	const frames = walls.map((item) => item.frame);
	const [first, last] = periodic ? [0, width] : voidSpan(frames, wall, reveal);
	const margin = periodic ? 0 : CORNER_MARGIN + hood;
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
