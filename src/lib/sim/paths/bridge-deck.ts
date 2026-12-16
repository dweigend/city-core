/** Surveys the center and both rails for grade, freeboard and one dry–wet–dry crossing. */

import { clamp } from 'three/src/math/MathUtils.js';
import { distance, type Point, tolerance } from '../grid/planar-geometry.ts';
import { groundHeight, terrainTrace } from '../grid/terrain-trace.ts';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import { sampleGround } from '../terrain/waterline.ts';
import { type BridgeAxis, type BridgeSection, offset, ramp } from './bridge-axis.ts';
import type { PathsInputs } from './path-options.ts';

interface Profile {
	/** Top elevations at the two feet, in meters. */
	readonly first: number;
	readonly last: number;
	/** Top elevations at the two grade breaks, in meters. */
	readonly entry: number;
	readonly exit: number;
	readonly span: number;
}

/** A surveyed slab with two ramps and a possibly sloping central span. */
export interface BridgeDeck extends BridgeAxis, Profile {
	/** Central slab width in meters. */
	readonly width: number;
	/** Steepest absolute grade of all three surveyed lines. */
	readonly grade: number;
}

/** Slab thickness and required freeboard under the slab, in meters. */
export const slab = { thickness: 0.24, freeboard: 0.35 } as const;
const seat = { embed: 0.18, length: 5, lift: 0.05 };
const strips = [0, 1, -1] as const;

/** Fits the highest feasible grade breaks, then lowers both by the smallest measured slack. */
export function fitDeck(
	surface: TerrainSurface,
	axis: BridgeAxis,
	inputs: PathsInputs
): BridgeDeck | undefined {
	const { span, sections } = axis;
	const { maxGrade, bridgeWidth: width } = inputs;
	if (span <= tolerance || span > inputs.bridgeSpan) return;
	const [start, middle, end] = shortestRuns(axis);
	if (Math.min(start, middle, end) <= tolerance) return;
	const first = bankHeight(surface, sections[0]);
	const last = bankHeight(surface, sections[sections.length - 1]);
	const near = first + start * maxGrade;
	const far = last + end * maxGrade;
	const entry = Math.min(near, far + middle * maxGrade);
	const exit = Math.min(far, near + middle * maxGrade);
	const ceiling = { first, entry, exit, last, span };
	let drop = maximumDrop(ceiling, start, end, maxGrade);
	for (const side of strips) {
		const slack = survey(surface, sections, side, ceiling);
		if (slack === undefined) return;
		drop = Math.min(drop, slack);
	}
	const grade = Math.max(
		Math.abs(entry - drop - first) / start,
		Math.abs(exit - entry) / middle,
		Math.abs(exit - drop - last) / end
	);
	if (!Number.isFinite(grade) || grade > maxGrade + tolerance) return;
	return { ...axis, width, first, last, entry: entry - drop, exit: exit - drop, grade };
}

/** Interpolates top elevation in meters along the three linear parts of a deck. */
export function deckHeight(deck: Profile, at: number): number {
	const { first, entry, exit, last, span } = deck;
	if (at < ramp) return first + (entry - first) * (at / ramp);
	if (at > ramp + span) return exit + (last - exit) * ((at - span - ramp) / ramp);
	return entry + (exit - entry) * ((at - ramp) / span);
}

function bankHeight(surface: TerrainSurface, section: BridgeSection): number {
	return Math.max(
		...strips.map((side) => groundHeight(surface, ...offset(section, side * section.half)))
	);
}

/** Constrain each grade by the shortest local run, rejecting any folded rail. */
function shortestRuns({ span, sections }: BridgeAxis): number[] {
	const lengths = [ramp, span, ramp];
	const runs = lengths.slice();
	for (let i = 1; i < sections.length; i++) {
		const before = sections[i - 1];
		const after = sections[i];
		const part = Number(before.at >= ramp) + Number(before.at >= ramp + span);
		for (const side of strips) {
			const start = offset(before, side * before.half);
			const end = offset(after, side * after.half);
			const forward =
				(end[0] - start[0]) * before.normal[1] - (end[1] - start[1]) * before.normal[0];
			const scale = forward > 0 ? distance(start, end) / (after.at - before.at) : 0;
			runs[part] = Math.min(runs[part], lengths[part] * scale);
		}
	}
	return runs;
}

function* probes(surface: TerrainSurface, sections: readonly BridgeSection[], side: number) {
	let start = offset(sections[0], side * sections[0].half);
	yield { point: start, at: 0 };
	for (let i = 1; i < sections.length; i++) {
		const end = offset(sections[i], side * sections[i].half);
		const from = sections[i - 1].at;
		const scale = (sections[i].at - from) / distance(start, end);
		const stops = terrainTrace(surface, start, end);
		for (let j = 1; j + 1 < stops.length; j++) {
			yield { point: stops[j], at: from + scale * distance(start, stops[j]) };
		}
		yield { point: end, at: sections[i].at };
		start = end;
	}
}

function survey(
	surface: TerrainSurface,
	sections: readonly BridgeSection[],
	side: number,
	deck: Profile
): number | undefined {
	let slack = Infinity;
	let changes = 0;
	let prior = 0;
	let previous = { gap: 0, height: 0 };
	for (const { point, at } of probes(surface, sections, side)) {
		if (!inside(surface, point)) return;
		const current = sampleGround(surface, point);
		const wet = current.gap < 0;
		if (wet && (!at || changes === 2)) return;
		if (wet !== previous.gap < 0) {
			changes++;
			const fraction = previous.gap / (previous.gap - current.gap);
			const shore = prior + fraction * (at - prior);
			const level = previous.height + fraction * (current.height - previous.height);
			slack = Math.min(slack, allowance(deck, shore, level + slab.thickness + slab.freeboard));
		}
		const support = Math.min(1, at / seat.length, (deck.span + 2 * ramp - at) / seat.length);
		const bed = current.height + support * slab.thickness - (1 - support) * seat.embed;
		const required = wet ? current.height - current.gap + slab.thickness + slab.freeboard : bed;
		slack = Math.min(slack, allowance(deck, at, required));
		if (slack < -tolerance) return;
		previous = current;
		prior = at;
	}
	if (changes === 2) return Math.max(0, slack);
}

function inside(surface: TerrainSurface, [x, z]: Point): boolean {
	return Math.max(Math.abs(x), Math.abs(z)) <= surface.size / 2;
}

/** A fixed foot has no share of the lift. Its own cross-slope must already clear the ground. */
function allowance(deck: Profile, at: number, required: number): number {
	const share = clamp(Math.min(at, deck.span + 2 * ramp - at) / ramp, 0, 1);
	const clearance = deckHeight(deck, at) - required;
	if (share <= tolerance) return clearance >= -tolerance ? Infinity : -Infinity;
	return clearance / share;
}

/** Both ends can descend until a ramp reaches the grade limit or loses its seat lift. */
function maximumDrop(deck: Profile, start: number, end: number, grade: number): number {
	const approach = deck.entry - deck.first + start * grade;
	const departure = deck.exit - deck.last + end * grade;
	const lift = Math.min(start, end) * grade - seat.lift;
	return Math.max(0, Math.min(approach, departure, lift));
}
