/** Seeded footprints of plant decks: centered, at an edge, or split into twins. */

import type { RoofField } from '../core/roof-field.ts';
import type { TubeTier } from '../core/tube-types.ts';
import { mix } from '../core/vector-math.ts';
import { rollOf } from './part-ranks.ts';

/** Extents along x and z in meters. */
type Size = readonly [width: number, depth: number];

/** Narrowest deck and narrowest passage between twin decks in meters. */
const MIN_DECK = 2.6;
const PASSAGE = 2;
/** Share of centered decks on fully ordered buildings; the rest moves to an edge or splits. */
const CENTERED = 0.4;

/** One or two rectangles that cover `share` of the field in seeded proportions and places. */
export function deckFootprints(
	tier: TubeTier,
	field: RoofField,
	share: number,
	order: number
): RoofField[] {
	const whole: Size = [field.x1 - field.x0, field.z1 - field.z0];
	const lengthwise = share ** mix(0.3, 0.7, rollOf(tier, 'deck-shape', 0));
	const size: Size = [whole[0] * lengthwise, (whole[1] * share) / lengthwise];
	if (Math.min(...size) < MIN_DECK) return [];
	const [u, v] = [rollOf(tier, 'deck', 0), rollOf(tier, 'deck', 1)];
	const layout = rollOf(tier, 'deck-layout', 0);
	const centered = CENTERED * order;
	if (layout < centered) return [place(field, mix(0.4, 0.6, u), 0.5, size)];
	const twins = layout < (1 + centered) / 2 ? twinSizes(whole, size, mix(0.5, 0.66, u)) : undefined;
	if (twins) return placeTwins(field, twins, whole[0] >= whole[1], v < 0.5);
	const edge = v < 0.5 ? 0 : 1;
	return [u < 0.5 ? place(field, u * 2, edge, size) : place(field, edge, u * 2 - 1, size)];
}

/** Rectangle at the relative position `(u, v)` of the space that it leaves in the field. */
function place({ wall, x0, x1, z0, z1 }: RoofField, u: number, v: number, [w, d]: Size): RoofField {
	const [left, back] = [mix(x0, x1 - w, u), mix(z0, z1 - d, v)];
	return { wall, x0: left, x1: left + w, z0: back, z1: back + d };
}

/** Twins stand at opposite ends, staggered across the field or aligned in its middle. */
function placeTwins(
	field: RoofField,
	twins: readonly [Size, Size],
	isAlongX: boolean,
	isStaggered: boolean
): RoofField[] {
	return twins.map((twin, end) => {
		const across = isStaggered ? end : 0.5;
		return isAlongX ? place(field, end, across, twin) : place(field, across, end, twin);
	});
}

/** Splits a deck along the longer side of the field; `undefined` without room for a passage. */
function twinSizes([width, depth]: Size, [w, d]: Size, split: number): [Size, Size] | undefined {
	const isAlongX = width >= depth;
	const [free, across] = isAlongX ? [width, depth] : [depth, width];
	const total = Math.min(isAlongX ? w : d, free - PASSAGE);
	const breadth = Math.min(across, (w * d) / total);
	const [first, second] = [total * split, total * (1 - split)];
	if (Math.min(first, second) < MIN_DECK) return undefined;
	const sizeOf = (length: number): Size => (isAlongX ? [length, breadth] : [breadth, length]);
	return [sizeOf(first), sizeOf(second)];
}
