/** Stands a faceted step shell on a round base storey and closes it with a round crown. */

import type { Vector2 } from 'three/src/math/Vector2.js';
import { aperturePane } from './aperture-pane.ts';
import { writeAperturePanel } from './aperture-panel.ts';
import type { FoldBounds, SurfacePoint } from './brutalist-frame.ts';
import { ARRIS, PLINTH, WALL } from './brutalist-patch.ts';
import { hasRecessedFoot, type TierDesign } from './brutalist-tier.ts';
import { circleRow, circleSegment, circleStation, insetDrum } from './drum-chords.ts';
import { type DrumFrame, drumBand, drumCaps, facetPoint } from './drum-shell.ts';
import { loggiaDepth } from './glazing-seat.ts';
import { ARCH_STEPS, archRing, MIN_OPENING } from './podium.ts';
import { stepPoint } from './step-chart.ts';
import type { StepSite } from './step-fronts.ts';
import type { StepMap } from './step-map.ts';
import { stepLedge } from './step-returns.ts';

/** Fewest stations on a solid round course per LOD, and on a base storey with flat windows. */
const ROUND = [64, 40, 20] as const;
const GLAZED_ROUND = 28;
/** Largest share of a base facet that its bay pier takes, and the web between two facets in meters. */
const PIER_SHARE = 0.3;
const WEB = 0.12;
/** Smallest terrace in meters between a chord and the arc of the crown behind it. */
const CROWN_LEDGE = 0.05;

/** Circle through the corners of a uniform step, divided so that every bay starts at a station. */
interface RoundCourse {
	readonly drum: DrumFrame;
	/** Circle stations per bay and around the drum. */
	readonly span: number;
	readonly count: number;
}

/** Closes the ground, base storey, crown and roof of a stepped drum; returns its ground windows. */
export function closeStepDrum(
	build: StepSite,
	drum: DrumFrame,
	bounds: FoldBounds,
	design: TierDesign
): number {
	const { map, lod } = build;
	const { opaque } = build.site.streams;
	const glazed = design.base !== 'battered' && lod < 2;
	const base = roundCourse(build, drum, map.foot, glazed ? GLAZED_ROUND : ROUND[lod]);
	const crown = roundCourse(build, drum, map.crown, ROUND[lod]);
	const { ground, openings } = glazed
		? glazedBase(build, base, bounds, design)
		: solidBase(build, base, bounds, design);
	baseSegments(build, base, bounds.base);
	crownLedges(build, crown, bounds.head);
	const rim = circleRow(crown.drum, crown.count, bounds.head);
	drumCaps(opaque, crown.drum, bounds, ground, rim, 0, design);
	return openings;
}

function roundCourse(
	{ map: { walls, unit, count: bays } }: StepSite,
	drum: DrumFrame,
	step: number,
	fewest: number
): RoundCourse {
	const { sin, cos } = walls[0].frame.start;
	// A chord that recedes by one meter moves its corners by the secant of half a turn.
	const secant = Math.hypot(1, sin / (1 + cos));
	const span = Math.ceil(fewest / bays);
	return { drum: insetDrum(drum, step * unit * secant), span, count: span * bays };
}

/**
 * Recess of the round crown in steps. Its arcs stand proud of the chords at the uniform step; where
 * one would cross a chord further out, the whole crown moves behind all chords of the last row.
 */
export function roundCrown({ walls, unit, rows, crown }: StepMap): number {
	const { reach, start } = walls[0].frame;
	const last = rows[rows.length - 1];
	// Ratio of the distances from the axis to the middle and to the end of a chord.
	const ratio = Math.sqrt((1 + start.cos) / 2);
	const arc = (reach - crown * unit) / ratio;
	const clear = (step: number) => step >= crown || arc + CROWN_LEDGE <= reach - step * unit;
	if (last.every(clear)) return crown;
	const innermost = reach - Math.max(crown, ...last) * unit;
	return (reach - (innermost - CROWN_LEDGE) * ratio) / unit;
}

/** Closes the level segments between the base storey and the chords that stand on it. */
function baseSegments({ map, site }: StepSite, course: RoundCourse, y: number): void {
	const { drum, span, count } = course;
	if (span === 1) return;
	for (let bay = 0; bay < map.count; bay++)
		circleSegment(site.streams.opaque, drum, { first: bay * span, span, count }, y, true);
}

/** Joins every chord of the last row to its arc of the crown by one face, so that none overlap. */
function crownLedges(build: StepSite, { drum, span, count }: RoundCourse, y: number): void {
	const { map } = build;
	for (let bay = 0; bay < map.count; bay++) {
		const [from, to] = [0, 1].map((end) => stepPoint(map, bay, end, map.crown, y).u);
		const arc = Array.from({ length: span - 1 }, (_, i) => {
			const station = span - 1 - i;
			const { point } = circleStation(drum, bay * span + station, count, y);
			return { point, u: from + ((to - from) * station) / span };
		});
		stepLedge(build, bay, 0, map.rows.length, arc);
	}
}

function solidBase(
	{ site }: StepSite,
	{ drum, count }: RoundCourse,
	{ base: height }: FoldBounds,
	{ base }: TierDesign
): { readonly ground: readonly SurfacePoint[]; readonly openings: number } {
	const { opaque } = site.streams;
	const finish = base === 'flush' ? WALL : PLINTH;
	const ground = circleRow(drum, count, 0, hasRecessedFoot(base) ? 0.08 * site.scale : 0);
	const top = circleRow(drum, count, height);
	if (base === 'battered') {
		const shoulder = circleRow(drum, count, height * 0.74, 0.46 * site.scale);
		drumBand(opaque, drum, ground, shoulder, finish);
		drumBand(opaque, drum, shoulder, top, ARRIS);
	} else drumBand(opaque, drum, ground, top, finish);
	return { ground, openings: 0 };
}

/** Opens every flat facet of the base storey between wide bay piers and slender webs. */
function glazedBase(
	build: StepSite,
	course: RoundCourse,
	{ base: height }: FoldBounds,
	{ base }: TierDesign
): { readonly ground: readonly SurfacePoint[]; readonly openings: number } {
	const { site, map, lod } = build;
	const { drum, span, count } = course;
	const finish = base === 'flush' ? WALL : PLINTH;
	const heel = Math.min(0.3, height * 0.1);
	const ground = circleRow(drum, count, 0, hasRecessedFoot(base) ? 0.08 * site.scale : 0);
	const foot = circleRow(drum, count, heel);
	const top = circleRow(drum, count, height);
	drumBand(site.streams.opaque, drum, ground, foot, finish);
	const arched = base === 'arcade';
	const field = { low: heel + 0.1, high: height * (arched ? 0.9 : 0.8) };
	const depth = loggiaDepth(drum.clearance);
	const { floor, datum } = site;
	const mullion = drum.width / count / 2;
	const grid = { depth, detail: lod, floor, datum, stride: 1, mullion };
	let openings = 0;
	for (let i = 0; i < count; i++) {
		const rings = facetOpening(course, i, field, arched ? ARCH_STEPS[lod] : 0);
		const panes = rings.map((ring) => aperturePane(ring, grid));
		const outer = [foot[i], foot[i + 1], top[i + 1], top[i]];
		const point = facetPoint(drum, foot[i].u, foot[i + 1].u, 0);
		const { glass } = site.walls[Math.floor(i / span) % map.count];
		writeAperturePanel(site.streams, outer, panes, point, { depth, glass, front: finish }, false);
		openings += panes.length;
	}
	return { ground, openings };
}

function facetOpening(
	{ drum, span, count }: RoundCourse,
	facet: number,
	{ low, high }: { readonly low: number; readonly high: number },
	archSteps: number
): Vector2[][] {
	const width = drum.width / count;
	const pier = Math.min(Math.max(0.24, width * span * 0.12), width * PIER_SHARE);
	const left = facet * width + (facet % span ? WEB : pier);
	const right = (facet + 1) * width - ((facet + 1) % span ? WEB : pier);
	if (Math.min(right - left, high - low) < MIN_OPENING) return [];
	return [archRing({ left, right, low, high }, archSteps)];
}
