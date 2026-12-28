/** Fits the shared fold budget and samples harmonic cantilevers with balconies in meters. */

import type { FacadeLod } from '../../facade/facade-types.ts';
import type { FoldBounds } from '../core/brutalist-frame.ts';
import { hasRecessedFoot, type TierDesign } from '../core/brutalist-tier.ts';
import { courseBudget } from '../core/fold-fit.ts';
import type { TrayCourse } from '../core/fold-site.ts';

/** Shares of the free depth that the cantilevers and the balconies may take from the core. */
const REACH_SHARE = 0.13;
const RECESS_SHARE = 0.09;
/** Deepest balcony, thickness of its parapet and height of its floor over the storey in meters. */
const MAX_RECESS = 1.5;
const PARAPET = 0.18;
const FLOOR = 0.15;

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
	const reach = Math.min(design.depth * 2.5, clearance * REACH_SHARE) * Math.abs(design.gradient);
	const setbacks = harmonic(count, reach, design.gradient > 0);
	const start = setbacks[0];
	const recess = Math.min(clearance * RECESS_SHARE, MAX_RECESS, design.depth * 1.1);
	const rows = trayBase(base, start, recess, design, lod);
	const fitted = (balcony: boolean) =>
		trayGroups(rows, design, lod, { reach, edges, bays, balcony });
	// Balconies give way before two storeys would have to share one tray.
	const balcony = lod < 2 && fitted(true) >= count;
	const groups = fitted(balcony);
	for (let i = 0, group = 1; i < count; group++) {
		const next = groupEnd(group, groups, count, lod === 2 ? Math.ceil(count / 5) : 1);
		const low = base + (span * i) / count;
		const high = base + (span * next) / count;
		const terrace = design.cut && i > 0 ? recess * 0.8 : 0;
		const inset = setbacks[next];
		if (reach > 0) rows.push({ y: low, inset, soffit: design.gradient > 0 });
		rows.push(...tray(low, high, { inset, recess, terrace }, lod, balcony));
		i = next;
	}
	return rows;
}

/** Last storey of a group: `step` storeys each, or an even share where fewer groups fit. */
function groupEnd(group: number, groups: number, count: number, step: number): number {
	if (groups < Math.ceil(count / step)) return Math.round((group * count) / groups);
	return Math.min(count, group * step);
}

/** What one tray costs: its edges and bays, and whether it overhangs or carries a balcony. */
interface TrayLoad {
	readonly reach: number;
	readonly edges: number;
	readonly bays: number;
	readonly balcony: boolean;
}

function trayGroups(
	rows: readonly TrayCourse[],
	design: TierDesign,
	lod: FacadeLod,
	{ reach, edges, bays, balcony }: TrayLoad
): number {
	// Six vertices for a split ruled face, and nine quads for a cast coffer.
	const coffer = lod === 0 ? 8 * Number(design.gradient > 0) : 0;
	const courses = (lod === 0 ? 5 : 3) + 4 * Number(balcony) + Number(reach > 0);
	// Five faces for a seated pane and six for the console beside it.
	const cost = edges * (courses + coffer) + (lod === 2 ? 0 : 5 * bays) + 6 * bays * Number(balcony);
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
	wall: Required<Pick<TrayCourse, 'inset' | 'recess' | 'terrace'>>,
	lod: FacadeLod,
	balcony: boolean
): TrayCourse[] {
	const { inset, recess } = wall;
	const rise = high - low;
	const foot = low + Math.min(rise * 0.32, 0.86);
	const head = high - Math.min(rise * 0.16, 0.32);
	const parapet = { inset, recess: Math.min(PARAPET, recess * 0.4) };
	const rows: TrayCourse[] = [{ y: foot, ...wall }];
	if (balcony) {
		const floor = Math.min(low + FLOOR, foot);
		rows.unshift(
			{ y: foot, inset },
			{ y: foot, ...parapet },
			{ y: floor, ...parapet, crest: foot },
			{ y: floor, ...wall, crest: foot }
		);
	} else if (lod === 0) rows.unshift({ y: foot - Math.min(rise * 0.045, 0.075), inset });
	const groove = { y: low + Math.min(rise * 0.04, 0.075), inset, recess: Math.min(0.08, recess) };
	if (lod === 0) rows.unshift(groove);
	return [...rows, { y: head, ...wall, ribbon: true }, { y: high, inset, edge: balcony }];
}
