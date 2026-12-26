/** Fits the shared fold budget and samples the harmonic cantilever section in meters. */

import type { FacadeLod } from '../../facade/facade-types.ts';
import type { FoldBounds } from '../core/brutalist-frame.ts';
import { hasRecessedFoot, type TierDesign } from '../core/brutalist-tier.ts';
import { courseBudget } from '../core/fold-fit.ts';
import type { TrayCourse } from '../core/fold-site.ts';

/** Fits harmonic setbacks and keeps the sign of the authored rise on all three LODs.
 * Circular shells omit the counts because they fit their azimuth samples separately. */
export function trayCourses(
	{ base, head, floor }: FoldBounds,
	design: TierDesign,
	lod: FacadeLod,
	clearance: number,
	edges = 0,
	bays = 0
): TrayCourse[] {
	const span = head - base;
	const count = Math.max(1, Math.min(24, Math.floor(span / (floor * design.order) + 1e-8)));
	const reach = Math.min(design.depth * 2.5, clearance * 0.18) * Math.abs(design.gradient);
	const setbacks = harmonic(count, reach, design.gradient > 0);
	const start = setbacks[0];
	const recess = Math.min(clearance * 0.075, 0.62, design.depth * 0.46);
	const rows = trayBase(base, start, recess, design, lod);
	const groups = trayGroups(rows, design, lod, reach, edges, bays);
	const step = lod === 2 ? Math.ceil(count / 5) : 1;
	const end =
		groups < Math.ceil(count / step)
			? (group: number) => Math.round((group * count) / groups)
			: (group: number) => Math.min(count, group * step);
	for (let i = 0, group = 1; i < count; group++) {
		const next = end(group);
		const low = base + (span * i) / count;
		const high = base + (span * next) / count;
		const terrace = design.cut && i > 0 ? recess * 0.8 : 0;
		const inset = setbacks[next];
		if (reach > 0) rows.push({ y: low, inset, soffit: design.gradient > 0 });
		rows.push(...tray(low, high, inset, recess, terrace, lod));
		i = next;
	}
	return rows;
}

function trayGroups(
	rows: readonly TrayCourse[],
	design: TierDesign,
	lod: FacadeLod,
	reach: number,
	edges: number,
	bays: number
): number {
	// Six vertices for a split ruled face, and nine quads for a cast coffer.
	const coffer = lod === 0 ? 8 * Number(design.gradient > 0) : 0;
	const courses = (lod === 0 ? 5 : 3) + Number(reach > 0);
	const cost = edges * (courses + coffer) + (lod === 2 ? 0 : 5 * bays);
	const plinth = (rows.length - 1) * edges + (rows.length > 2 ? 5 * bays : 0);
	const capacity = courseBudget(lod, design, edges) - plinth;
	return Math.max(1, Math.floor(capacity / Math.max(1, cost)));
}

function trayBase(
	base: number,
	start: number,
	recess: number,
	design: TierDesign,
	lod: FacadeLod
): TrayCourse[] {
	const solid = design.base === 'battered';
	const foot = recess * 0.2 * Number(hasRecessedFoot(design.base));
	const rows: TrayCourse[] = [{ y: 0, inset: start + foot }];
	if (lod < 2 && !solid)
		rows.push(
			{ y: base * 0.14, inset: start, recess },
			{ y: base * 0.78, inset: start, recess, ribbon: true }
		);
	rows.push({ y: base, inset: start });
	return rows;
}

function harmonic(count: number, reach: number, reverse: boolean): number[] {
	const sums = [0];
	for (let i = 1; i <= count; i++) sums.push(sums[i - 1] + 1 / (2 * i));
	const setbacks = sums.map((sum) => (reach * sum) / sums[count]);
	return reverse ? setbacks.reverse() : setbacks;
}

function tray(
	low: number,
	high: number,
	inset: number,
	recess: number,
	terrace: number,
	lod: FacadeLod
): TrayCourse[] {
	const rise = high - low;
	const foot = low + Math.min(rise * 0.32, 0.86);
	const head = high - Math.min(rise * 0.16, 0.32);
	const rows: TrayCourse[] = [{ y: foot, inset, recess, terrace }];
	if (lod === 0)
		rows.unshift(
			{ y: low + Math.min(rise * 0.04, 0.075), inset, recess: recess * 0.13 },
			{ y: foot - Math.min(rise * 0.045, 0.075), inset }
		);
	return [...rows, { y: head, inset, recess, terrace, ribbon: true }, { y: high, inset }];
}
