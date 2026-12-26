/** Mirrored doubly ruled fields, leaning piers and a zigzag parapet. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { FacadeLod, FacadeMesh } from '../facade/facade-types.ts';
import type { FoldBounds } from './brutalist-frame.ts';
import type { BrutalistParams } from './brutalist-params.ts';
import { ARRIS } from './brutalist-patch.ts';
import { buildFold, type FoldProfile } from './fold-body.ts';
import { type CrownCourse, foldRoof, hollowCrown } from './fold-roof.ts';
import type { FoldStation } from './fold-wall.ts';

const CHAMFER = 0.075;

/** Builds paired ruled bays with the same exposed wall reflectance at LOD 0 and 1. */
export function buildHypar(
	envelope: Envelope,
	design: BrutalistParams,
	lod: FacadeLod
): FacadeMesh {
	return buildFold(envelope, design, lod, (bounds) => hyparProfile(bounds, design, lod));
}

function hyparProfile(bounds: FoldBounds, design: BrutalistParams, lod: FacadeLod): FoldProfile {
	const { base, head, height, floor } = bounds;
	const span = head - base;
	const period = floor * design.order;
	const count = Math.max(1, Math.round(span / period));
	const orders = Math.min(24, count);
	const regular = count === orders ? period : span / orders;
	const ends = Array.from({ length: orders }, (_, i) =>
		i === orders - 1 ? head : base + (i + 1) * regular
	);
	const turns = ends.flatMap((end, i) => [(end + (ends[i - 1] ?? base)) / 2, end]).slice(0, -1);
	return {
		bays: (width, limit) =>
			2 * Math.max(1, Math.min(Math.floor(limit / 2), Math.round(width / (2 * design.bay)))),
		stations: (pitch, i) => hyparStations(pitch, design.solid, i, lod),
		depth: ({ fold }, { frame, pitch }, y) => {
			const range = Math.min(design.depth, frame.clearance * 0.19, pitch * 0.24);
			const turn = orderTurn(base, ends, Math.max(y, base));
			const slope = turn + design.gradient * (1 - Math.abs(turn));
			return Math.min(0.09, range * 0.31) + range * (1 - fold * slope);
		},
		turns: design.gradient === 0 ? ends.slice(0, -1) : turns,
		coarse: coarseCourses(ends.slice(0, -1), turns, design.gradient),
		roof: (site, body) => {
			const cores = [4.1, 3.2].slice(0, design.cores).map((rise) => Math.min(rise, height * 0.5));
			foldRoof(site, body, hyparCrown(bounds, lod, site.scale), cores);
		}
	};
}

function orderTurn(base: number, ends: readonly number[], y: number): number {
	const i = ends.findIndex((end) => y <= end);
	if (i < 0) return 1;
	const start = ends[i - 1] ?? base;
	const sign = (ends.length - i) % 2 === 0 ? 1 : -1;
	return sign * (1 - (2 * (y - start)) / (ends[i] - start));
}

function coarseCourses(
	peaks: readonly number[],
	turns: readonly number[],
	gradient: number
): readonly number[] {
	const points = gradient === 0 ? peaks : turns;
	if (points.length <= 6) return points;
	const count = Math.min(5, peaks.length);
	const coarse = Array.from({ length: count }, (_, i) => {
		const index = Math.floor((i * (peaks.length - 1)) / Math.max(1, count - 1));
		// Keep alternating high and low turns when coarsening several orders.
		return peaks[Math.max(0, index - ((index - i) % 2))];
	});
	return gradient === 0 ? coarse : [turns[0], ...coarse];
}

function hyparStations(pitch: number, solid: number, index: number, lod: FacadeLod): FoldStation[] {
	const sign = index % 2 === 0 ? 1 : -1;
	const center = pitch / 2;
	const pier = pitch * (0.095 + 0.12 * solid);
	const window = pitch * (1 - solid) * 0.35;
	const station = (u: number, opening = false) => ({
		u,
		fold: sign * ((2 * u) / pitch - 1),
		opening
	});
	if (lod === 2) return [station(pier, true), station(pitch - pier)];
	return [
		station(pier),
		station(center - window, true),
		station(center + window),
		station(pitch - pier)
	];
}

function hyparCrown({ height, head }: FoldBounds, lod: FacadeLod, scale: number): CrownCourse[] {
	const span = height - head;
	const chamfer = Math.min(CHAMFER, span * 0.045);
	const rise = ({ fold }: FoldStation) => (fold - 1) * Math.min(span * 0.18, 0.36);
	const relief = ({ fold }: FoldStation) => (1 - fold) * 0.21 * scale;
	const cap = { y: height, rise, relief, inset: 0.15, style: ARRIS };
	const courses: CrownCourse[] = [{ y: head + span * 0.19, relief, inset: 0.075 }];
	if (lod === 0) courses.push({ y: height - chamfer, rise, relief, inset: 0.15 - chamfer });
	return [...courses, cap, ...hollowCrown(cap, head + span * 0.12, 0.79, chamfer)];
}
