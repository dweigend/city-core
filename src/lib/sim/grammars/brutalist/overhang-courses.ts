/** Derives the shared harmonic cantilever and terrace section in meters. */

import type { FacadeLod } from '../facade/facade-types.ts';
import type { FoldBounds } from './brutalist-frame.ts';
import type { BrutalistParams } from './brutalist-params.ts';

/** Sampled slab or ribbon course. The zero elevation is the envelope foundation. */
export interface TrayCourse {
	readonly y: number;
	readonly inset: number;
	readonly recess?: number;
	readonly terrace?: number;
	readonly ribbon?: boolean;
	readonly soffit?: boolean;
}

/** Fits harmonic setbacks and keeps the sign of the authored rise on all three LODs. */
export function trayCourses(
	{ base, head, floor }: FoldBounds,
	design: BrutalistParams,
	lod: FacadeLod,
	clearance: number
): TrayCourse[] {
	const span = head - base;
	const count = Math.max(1, Math.min(24, Math.floor(span / (floor * design.order) + 1e-8)));
	const reach = Math.min(design.depth * 2.5, clearance * 0.18) * Math.abs(design.gradient);
	const setbacks = harmonic(count, reach, design.gradient > 0);
	const step = Math.max(1, Math.ceil(count / (lod === 2 ? 5 : count)));
	const start = setbacks[0];
	const recess = Math.min(clearance * 0.075, 0.62, design.depth * 0.46);
	const solid = design.base === 'battered';
	const rows: TrayCourse[] = [{ y: 0, inset: start + (solid ? 0 : recess * 0.2) }];
	if (lod < 2 && !solid)
		rows.push(
			{ y: base * 0.14, inset: start, recess },
			{ y: base * 0.78, inset: start, recess, ribbon: true }
		);
	rows.push({ y: base, inset: start });
	for (let i = 0; i < count; i += step) {
		const next = Math.min(count, i + step);
		const low = base + (span * i) / count;
		const high = base + (span * next) / count;
		const terrace = design.cut && i > 0 ? recess * 0.8 : 0;
		const inset = setbacks[next];
		if (reach > 0) rows.push({ y: low, inset, soffit: design.gradient > 0 });
		rows.push(...tray(low, high, inset, recess, terrace, lod));
	}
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
