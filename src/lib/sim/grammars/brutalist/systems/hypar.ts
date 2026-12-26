/** Mirrored doubly ruled fields, leaning piers and a zigzag parapet. */

import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import type { FoldBounds } from '../core/brutalist-frame.ts';
import { ARRIS } from '../core/brutalist-patch.ts';
import type { BrutalistTier, TierDesign } from '../core/brutalist-tier.ts';
import { buildFold } from '../core/fold-body.ts';
import type { FoldProfile } from '../core/fold-fit.ts';
import { type CrownCourse, foldRoof, hollowCrown } from '../core/fold-roof.ts';
import type { FoldStation } from '../core/fold-site.ts';

const CHAMFER = 0.075;

/** Builds paired ruled bays with the same exposed wall reflectance at LOD 0 and 1. */
export function buildHypar(input: BrutalistTier, plan: TierDesign, lod: FacadeLod): FacadeMesh {
	return buildFold(input, plan, lod, (bounds, detail) => hyparProfile(bounds, plan, lod, detail));
}

function hyparProfile(bounds: FoldBounds, plan: TierDesign, lod: FacadeLod, detail: number) {
	const { base, head, height, floor } = bounds;
	const span = head - base;
	const period = floor * plan.order;
	const count = Math.max(1, Math.round(span / period));
	const orders = Math.ceil(Math.min(24, count) / detail);
	const regular = count === orders ? period : span / orders;
	const ends = Array.from({ length: orders }, (_, i) =>
		i === orders - 1 ? head : base + (i + 1) * regular
	);
	const turns = ends.flatMap((end, i) => [(end + (ends[i - 1] ?? base)) / 2, end]).slice(0, -1);
	return {
		bays: (width, limit) => Math.max(1, Math.min(limit, Math.round(width / plan.bay))),
		stations: (pitch, i, total) => hyparStations(pitch, i, total, plan, lod),
		depth: ({ fold }, { frame, pitch }, y) => {
			const range = Math.min(hyparDepth(pitch, plan.depth), frame.clearance * 0.19);
			const turn = orderTurn(base, ends, Math.max(y, base));
			const slope = turn + plan.gradient * (1 - Math.abs(turn));
			return Math.min(CHAMFER, range * 0.3) + range * (1 - fold * slope);
		},
		turns: plan.gradient === 0 ? ends.slice(0, -1) : turns,
		coarse: coarseCourses(ends.slice(0, -1), turns, plan.gradient),
		roof: (site, body) => {
			const cores = [4.1, 3.2].slice(0, plan.cores).map((rise) => Math.min(rise, height * 0.5));
			foldRoof(site, body, hyparCrown(bounds, lod, site.scale, plan.covered), cores);
		}
	} satisfies FoldProfile;
}

function orderTurn(base: number, ends: readonly number[], y: number): number {
	const i = ends.findIndex((end) => y <= end);
	if (i < 0) return 1;
	const start = ends[i - 1] ?? base;
	const sign = (ends.length - i) % 2 === 0 ? 1 : -1;
	return sign * (1 - (2 * (y - start)) / (ends[i] - start));
}

function coarseCourses(peaks: number[], turns: number[], gradient: number) {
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

function hyparDepth(pitch: number, depth: number): number {
	return Math.min(depth, pitch * 0.175);
}

function hyparStations(
	pitch: number,
	index: number,
	count: number,
	{ depth, solid }: TierDesign,
	lod: FacadeLod
): FoldStation[] {
	const sign = index % 2 === 0 ? 1 : -1;
	const pier = pitch * (0.075 + (solid - 0.35) * 0.11);
	const arris = Math.min(CHAMFER, pier * 0.35);
	const corner = Math.max(pier, 2 * hyparDepth(pitch, depth) + 3 * arris);
	const left = index === 0 ? corner : pier;
	const right = pitch - (index === count - 1 ? corner : pier);
	const foldAt = (u: number) => sign * ((2 * u) / pitch - 1);
	if (lod === 2)
		return [
			{ u: left, fold: -sign, opening: true },
			{ u: right, fold: sign }
		];
	return [
		{ u: left - arris, fold: -sign, arris: true },
		{ u: left, fold: foldAt(left), opening: true },
		{ u: right, fold: foldAt(right), arris: true },
		{ u: right + arris, fold: sign }
	];
}

function hyparCrown(
	{ height, head }: FoldBounds,
	lod: FacadeLod,
	scale: number,
	covered: boolean
): CrownCourse[] {
	const span = height - head;
	const chamfer = Math.min(CHAMFER, span * 0.045);
	const rise = ({ fold }: FoldStation) => (fold - 1) * Math.min(span * 0.18, 0.36);
	const relief = ({ fold }: FoldStation) => (1 - fold) * 0.21 * scale;
	if (covered) {
		const lip = { y: height - chamfer, inset: 0.15 - chamfer };
		return [
			{ y: head + span * 0.19, relief, inset: 0.075 },
			lip,
			{ y: height, inset: 0.15, style: ARRIS }
		];
	}
	const cap = { y: height, rise, relief, inset: 0.15, style: ARRIS };
	const courses: CrownCourse[] = [{ y: head + span * 0.19, relief, inset: 0.075 }];
	if (lod === 0) courses.push({ y: height - chamfer, rise, relief, inset: 0.15 - chamfer });
	return [...courses, cap, ...hollowCrown(cap, head + span * 0.12, 0.79, chamfer)];
}
