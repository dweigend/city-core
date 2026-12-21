/**
 * Vertical elevation profiling, contiguous span extraction, and run packing for the 'spine' pattern.
 * Guarantees grounded ramp ends stay within maxGrade while the elevated deck clears street headroom.
 */

import type { Section } from '../ports.ts';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import { sampleGround } from '../terrain/waterline.ts';
import { checkSectionsClear } from './clearance.ts';
import type { ClearanceWorld } from './clearance-world.ts';
import type { SkywayReservations } from './reservations.ts';
import type { SkywaysInputs } from './skyway-options.ts';
import type { SkywayRun } from './skyway-plan.ts';
import type { SpineStation } from './spine-corridor.ts';

/** Inclusive index range returned by longestSpan(). */
export type SpanRange = readonly [number, number];

const rampShape = { gradeFactor: 0.98, blendFrac: 0.06 } as const;

/** Trims a resampled spine polyline to its longest building- and water-free sub-stretch. */
export function trimClearSpineXZ(
	clearance: ClearanceWorld,
	surface: TerrainSurface,
	plan: readonly SpineStation[],
	inputs: SkywaysInputs
): readonly SpineStation[] {
	const half = Math.max(1.2, inputs.width * 0.5);
	const opts = { thickness: inputs.thickness, headroom: inputs.headroom, allowGroundTouch: true };
	const secs: Section[] = plan.map((s) => ({
		point: [s.xz[0], sampleGround(surface, s.xz).height + 4, s.xz[1]],
		normal: s.normal,
		at: s.at,
		left: half,
		right: half
	}));
	const range = longestSpan(
		secs.length - 1,
		(i) => !checkSectionsClear(clearance, [secs[i], secs[i + 1]], opts)
	);
	if (!range || range[1] - range[0] < 4) return [];
	const base = plan[range[0]].at;
	return plan.slice(range[0], range[1] + 2).map((s) => ({ ...s, at: s.at - base }));
}

/** Finds the longest contiguous inclusive range [start, end] where pred(i) holds. */
export function longestSpan(
	count: number,
	pred: (index: number) => boolean,
	metric: (start: number, end: number) => number = (a, b) => b - a
): SpanRange | null {
	let best: SpanRange | null = null;
	let bestScore = -Infinity;
	let start = -1;
	for (let i = 0; i <= count; i++) {
		const ok = i < count && pred(i);
		if (ok && start < 0) start = i;
		if (ok || start < 0) continue;
		const score = metric(start, i - 1);
		if (score > bestScore) {
			bestScore = score;
			best = [start, i - 1];
		}
		start = -1;
	}
	return best;
}

/** Evaluates a C1-smooth grounded-ramp-to-deck elevation profile along a SpineStation sequence. */
export function buildProfileSections(
	plan: readonly SpineStation[],
	groundY: readonly number[],
	deckY: number,
	thickness: number,
	maxGrade: number,
	half: number
): Section[] {
	const total = plan[plan.length - 1].at;
	const y0 = Math.min(deckY, groundY[0] + thickness);
	const y1 = Math.min(deckY, groundY[groundY.length - 1] + thickness);
	const factor = 1 / ((1 - rampShape.blendFrac) * maxGrade * rampShape.gradeFactor);
	const ramp0 = Math.max(0, deckY - y0) * factor;
	const ramp1 = Math.max(0, deckY - y1) * factor;
	const ys = plan.map((s) => profileY(s.at, total, y0, y1, deckY, ramp0, ramp1));
	const range = longestSpan(plan.length, (i) => ys[i] >= groundY[i] + thickness - 0.02);
	if (!range || range[1] - range[0] < 5) return [];
	const base = plan[range[0]].at;
	const out: Section[] = [];
	for (let i = range[0]; i <= range[1]; i++) {
		const s = plan[i];
		out.push(
			Object.freeze({
				point: Object.freeze([s.xz[0], Math.max(ys[i], groundY[i] + thickness), s.xz[1]] as const),
				normal: Object.freeze(s.normal),
				at: s.at - base,
				left: half,
				right: half
			})
		);
	}
	return out;
}

/** Re-zeros Section.at stations for a sliced sub-run. */
export function reindexSections(slice: readonly Section[]): readonly Section[] {
	const base = slice[0].at;
	return Object.freeze(slice.map((s) => Object.freeze({ ...s, at: s.at - base })));
}

/** Returns peak absolute slope (rise / horizontal run) across consecutive Section points. */
export function peakGrade(sections: readonly Section[]): number {
	let max = 0;
	for (let i = 1; i < sections.length; i++) {
		const a = sections[i - 1].point;
		const b = sections[i].point;
		const horiz = Math.hypot(b[0] - a[0], b[2] - a[2]);
		if (horiz > 1e-4) max = Math.max(max, Math.abs(b[1] - a[1]) / horiz);
	}
	return max;
}

/** Verifies and constructs one grounded access ramp joining a spine end at <= maxGrade. */
export function buildSpineRamp(args: {
	readonly clearance: ClearanceWorld;
	readonly reservations: SkywayReservations;
	readonly child: string;
	readonly key: string;
	readonly spineKey: string;
	readonly slice: readonly Section[];
	readonly toSpine: boolean;
	readonly inputs: SkywaysInputs;
}): SkywayRun | null {
	const { clearance, reservations, child, key, spineKey, slice, toSpine, inputs } = args;
	if (slice.length < 2) return null;
	const sections = reindexSections(slice);
	if (peakGrade(sections) > inputs.maxGrade + 1e-4) return null;
	const hit = checkSectionsClear(clearance, sections, {
		thickness: inputs.thickness,
		headroom: inputs.headroom,
		allowGroundTouch: true
	});
	if (hit || reservations.checkClash(sections, inputs.clashGap, new Set([key, spineKey])))
		return null;
	const run = makeSpineRun(
		child,
		key,
		'adapter',
		sections,
		inputs.thickness,
		toSpine ? 'round' : 'none',
		toSpine ? 'none' : 'round'
	);
	return Object.freeze({
		...run,
		fromPort: toSpine ? undefined : `${spineKey}/out`,
		toPort: toSpine ? `${spineKey}/out` : undefined
	});
}

/** Constructs an immutable SkywayRun from re-indexed sections. */
export function makeSpineRun(
	child: string,
	key: string,
	kind: SkywayRun['kind'],
	sections: readonly Section[],
	thickness: number,
	capStart: SkywayRun['capStart'],
	capEnd: SkywayRun['capEnd']
): SkywayRun {
	const first = sections[0];
	const last = sections[sections.length - 1];
	return Object.freeze({
		key,
		child,
		kind,
		sections,
		thickness,
		grade: peakGrade(sections),
		length: last.at,
		rise: last.point[1] - first.point[1],
		capStart,
		capEnd
	});
}

function profileY(
	at: number,
	total: number,
	y0: number,
	y1: number,
	deckY: number,
	ramp0: number,
	ramp1: number
): number {
	const up = ramp0 > 1e-3 && at < ramp0 ? y0 + (deckY - y0) * blendRamp(at / ramp0) : deckY;
	const rem = total - at;
	const down = ramp1 > 1e-3 && rem < ramp1 ? y1 + (deckY - y1) * blendRamp(rem / ramp1) : deckY;
	return Math.min(deckY, up, down);
}

function blendRamp(u: number): number {
	const t = Math.max(0, Math.min(1, u));
	const b = rampShape.blendFrac;
	const slope = 1 / (1 - b);
	if (t < b) return (slope * t * t) / (2 * b);
	if (t > 1 - b) return 1 - (slope * (1 - t) * (1 - t)) / (2 * b);
	return slope * (t - b * 0.5);
}
