/** Builds circumferential relief and glazing profiles on the validated circular chart. */

import { hashSeed } from '../../../seeded-random.ts';
import { type FacadeLod, type FacadeMesh, MaterialRole } from '../../facade/facade-types.ts';
import { type FoldBounds, foldBounds, type SurfacePoint, wallPoint } from './brutalist-frame.ts';
import { PLINTH, WALL } from './brutalist-patch.ts';
import {
	BRUTALIST_LIMITS,
	type BrutalistTier,
	hasRecessedFoot,
	type TierDesign
} from './brutalist-tier.ts';
import {
	type BrutalistStreams,
	brutalistStreams,
	finishBrutalist,
	type SurfaceStyle
} from './brutalist-writer.ts';
import { type DrumFrame, drumBand, drumCaps } from './drum-shell.ts';
import type { TrayCourse } from './fold-site.ts';
import { glazingStyle } from './glazing-seat.ts';

/** Wall patches per LOD of a drum with fitted courses, and of one that keeps every floor slab. */
const PATCHES = { fitted: [5400, 2600, 550], storeys: [10800, 5600, 550] } as const;
const METAL = { role: MaterialRole.metal } as const;
/** Distance in meters within which a floor level coincides with the base or the crown. */
const CONTACT = 1e-4;
/** Lowest glazed course in meters; anything lower becomes part of the slab band. */
const MIN_RIBBON = 0.05;

interface Section extends TrayCourse {
	readonly relief?: number;
}

type DrumCourses = (
	bounds: FoldBounds,
	design: TierDesign,
	lod: FacadeLod,
	radius: number
) => readonly Section[];

type DrumProfile = ReturnType<typeof drumProfile>;

/** Builds one cylindrical variant; Continua shares the chart with its analytic saddle builder. */
export function buildDrum(
	tier: BrutalistTier,
	frame: DrumFrame,
	design: TierDesign,
	lod: FacadeLod,
	courses: DrumCourses = drumSections
): FacadeMesh {
	const bounds = foldBounds(tier, design);
	const sections = courses(bounds, design, lod, frame.circle.radius);
	const profile = drumProfile(frame, bounds, design, lod, sections);
	const { rows, pitch, knots } = profile;
	const bays = Math.round(frame.width / pitch);
	const size = bays * knots.length * (rows.length + 4) * 4;
	const streams = brutalistStreams(tier, size, lod === 2 ? 0 : Math.ceil(size / 3));
	const plinth = design.base === 'flush' ? WALL : PLINTH;
	const start = drumRow(profile, rows[0]);
	const glass = glazingStyle(pitch, hashSeed(tier.seed, 'drum', frame.key));
	let last = start;
	let openings = 0;
	for (const section of rows.slice(1)) {
		const row = drumRow(profile, section);
		if (section.ribbon || section.relief || design.system === 'overhang')
			openings += drumCourse(streams, profile, last, row, section.ribbon ? glass : undefined);
		else drumBand(streams.opaque, frame, last, row, section.y <= bounds.base ? plinth : WALL);
		last = row;
	}
	drumCaps(streams.opaque, frame, bounds, start, last, rows[rows.length - 1].inset, design);
	const floors = Math.floor(bounds.height / bounds.floor);
	return finishBrutalist(streams, { walls: 1, bays, floors, openings });
}

function drumProfile(
	frame: DrumFrame,
	bounds: FoldBounds,
	design: TierDesign,
	lod: FacadeLod,
	rows: readonly Section[]
) {
	const knots = azimuths(design, lod);
	const share = design.limits[0] / BRUTALIST_LIMITS[lod][0];
	const patches = PATCHES[design.system === 'overhang' ? 'fitted' : 'storeys'][lod] * share;
	const maxSpans = Math.floor(patches / (rows.length + 5));
	const bays = Math.max(
		4,
		Math.min(Math.floor(maxSpans / knots.length), Math.round(frame.width / design.bay))
	);
	const pitch = frame.width / bays;
	return { bounds, frame, design, pitch, rows, knots, lod };
}

function drumSections(bounds: FoldBounds, design: TierDesign, lod: FacadeLod): Section[] {
	const { base, head, floor, datum } = bounds;
	const [heel, foot] = hasRecessedFoot(design.base) ? [0.13, 0.05] : [0, 0];
	const battered = design.base === 'battered';
	const half = Math.min(0.18, floor * 0.08);
	// The ground ribbon starts above a floor level that lies below the transfer.
	const level = datum + Math.floor((base - CONTACT - datum) / floor) * floor;
	const sill = Math.max(base * 0.3, battered ? 0 : Math.min(base * 0.82, level + half));
	const rows: Section[] = [
		{ y: 0, inset: heel },
		{ y: sill, inset: battered ? 0.25 : foot }
	];
	const shell = { inset: 0, relief: 0.75 };
	if (lod === 2) return [...rows, { y: base, ...shell }, { y: head, ...shell, ribbon: true }];
	if (!battered && base * 0.82 - sill > MIN_RIBBON)
		rows.push({ y: base * 0.82, inset: foot, ribbon: true });
	rows.push({ y: base, inset: 0, relief: 0.28 });
	return [...rows, ...storeyCourses(bounds, half)];
}

/** Bounds every storey ribbon by slab bands. A band at the base or the crown merges with it. */
function storeyCourses({ base, head, floor, datum }: FoldBounds, half: number): Section[] {
	const rows: Section[] = [];
	let ribbon = true;
	let y = datum + (Math.floor((base + CONTACT - datum) / floor) + 1) * floor;
	for (; y < head - CONTACT; y += floor) {
		if (y - half > base + MIN_RIBBON) rows.push({ y: y - half, inset: 0, relief: 1, ribbon: true });
		ribbon = y + half < head - MIN_RIBBON;
		if (ribbon) rows.push({ y: y + half, inset: 0, relief: 1 });
	}
	return [...rows, { y: head, inset: 0, ribbon }];
}

function azimuths({ system, solid }: TierDesign, lod: FacadeLod): readonly number[] {
	const jamb = 0.12 + solid * 0.16;
	if (lod === 2) return system === 'overhang' ? [0, 0.33, 0.67] : [0, jamb, 0.5, 1 - jamb];
	return lod === 1
		? [0, jamb, 0.5, 1 - jamb]
		: [0, jamb * 0.76, jamb, 0.47, 0.53, 1 - jamb, 1 - jamb * 0.76];
}

function drumRow(profile: DrumProfile, section: Section): SurfacePoint[] {
	const { frame, pitch, knots } = profile;
	const count = Math.round(frame.width / pitch) * knots.length;
	return Array.from({ length: count + 1 }, (_, i) => {
		const bay = Math.floor(i / knots.length);
		const phase = knots[i % knots.length];
		const u = i === count ? frame.width : (bay + phase) * pitch;
		const inset = Math.min(frame.circle.radius * 0.65, radialInset(profile, section, bay, phase));
		return wallPoint(frame, u, section.y, inset, (section.recess ?? 0) * 0.2);
	});
}

function radialInset(
	{ design, frame, bounds, pitch }: DrumProfile,
	{ y, inset, relief = 0, recess = 0, terrace = 0 }: Section,
	bay: number,
	phase: number
): number {
	const { system, depth, gradient, order } = design;
	const across = Math.min(phase, 1 - phase);
	if (system === 'overhang') return inset + recess + terrace * Math.sin(Math.PI * phase) ** 2;
	const range = Math.min(depth, frame.circle.radius * 0.25, pitch * 0.48);
	if (system === 'pleat') {
		const up = y / bounds.height;
		const taper = gradient < 0 ? 1 - (1 - up) ** 2 : (1 - up) ** 2;
		return (
			inset + range * Math.min(1, 4 * across) * (0.25 + 0.75 * Math.abs(gradient) * taper) * relief
		);
	}
	if (system === 'hypar') {
		if (phase === 0) return inset;
		const turn = Math.cos((Math.PI * (y - bounds.base)) / (bounds.floor * order));
		const handed = (bay % 2 ? -1 : 1) * (2 * phase - 1);
		return (
			inset + range * (0.57 + 0.4 * handed * (turn + gradient * (1 - Math.abs(turn)))) * relief
		);
	}
	return inset + range * relief * Math.min(1, Math.max(0, (across - 0.12) / 0.14));
}

function drumCourse(
	streams: BrutalistStreams,
	{ frame, lod, pitch, knots }: DrumProfile,
	low: readonly SurfacePoint[],
	high: readonly SurfacePoint[],
	glass?: SurfaceStyle
): number {
	let openings = 0;
	const backing = lod === 2 && glass ? { ...WALL, pitch, key: frame.width } : WALL;
	const transparent = lod === 2 ? backing : (glass ?? WALL);
	const jamb = knots[lod === 0 ? 2 : 1];
	for (let i = 1; i < low.length; i++) {
		const from = knots[(i - 1) % knots.length];
		const to = knots[i % knots.length] || 1;
		const center = (from + to) / 2;
		const style = center < jamb || center > 1 - jamb ? backing : transparent;
		const material = style === glass && from === 0.47 ? METAL : style;
		const open = material.role === MaterialRole.glass;
		const writer = open ? streams.glass : streams.opaque;
		writer.ruled([low[i - 1], low[i], high[i], high[i - 1]], material);
		openings += Number(open);
	}
	return openings;
}
