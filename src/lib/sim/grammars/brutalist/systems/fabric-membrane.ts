/**
 * Closed form of a fabric mold filled with wet concrete.
 *
 * A membrane under hydrostatic pressure obeys `-T w'' = ρg (H - y)` with `w(0) = w(H) = 0`, so
 * `w = ρg / 6T · y (H - y)(2H - y)`: the belly sits at 0.423 H, below the middle. Across the bay the
 * section is multiplied by the parabola `4x (1 - x)`. Every pillow swells to its own depth, leans its
 * crest across the bay and may be tied back at one anchor, which dimples the belly.
 */

import { rng } from '../../../seeded-random.ts';

/** Largest value of `t (1 - t)(2 - t)`, reached at `t = 1 - 1 / √3`. */
const PEAK = 2 / (3 * Math.sqrt(3));

/** Seeded swell of a pillow as a share of the authored depth. */
const SWELL = [0.5, 0.96] as const;
/** Largest lean of a crest; a larger one would push the belly past the wall plane. */
const LEAN = 0.4;
/** Share of the pillows with an anchor, its depth as a share of the bulge, and its radius. */
const TIED = 0.6;
const DIMPLE = { depth: 0.7, radius: 0.34 } as const;
/** Step of the central differences. */
const STEP = 1e-3;

/** Mean of the bulge over all pillows as a share of the authored depth. */
export const MEAN_BULGE = ((1 / 4 / PEAK / 1.5) * (SWELL[0] + SWELL[1])) / 2;

/** Seeded form of one pillow. */
export interface PillowShape {
	readonly swell: number;
	/** Signed lean of the crest between both ties. */
	readonly lean: number;
	/** Width and height share of the anchor, and its depth, which is 0 without one. */
	readonly anchor: readonly [x: number, t: number, depth: number];
}

/** Draws the form of a pillow; `anchored: false` omits an anchor that few samples would miss. */
export function pillowShape(seed: number, key: string, anchored: boolean): PillowShape {
	const random = rng(seed, `fabric/${key}`);
	const swell = SWELL[0] + (SWELL[1] - SWELL[0]) * random();
	const lean = LEAN * (2 * random() - 1);
	const anchor = [0.36 + 0.28 * random(), 0.36 + 0.24 * random()] as const;
	const tied = anchored && random() < TIED;
	return { swell, lean, anchor: [...anchor, tied ? DIMPLE.depth : 0] };
}

/** Bulge in [0, 1] at a width share `x` and a height share `t` of a pillow; 0 along its border. */
export function pillowBulge({ swell, lean, anchor }: PillowShape, x: number, t: number): number {
	const [column, row, depth] = anchor;
	const near = Math.max(0, 1 - ((x - column) ** 2 + (t - row) ** 2) / DIMPLE.radius ** 2);
	const crest = 1 + lean * (2 * x - 1) * (2 * t - 1);
	return swell * crossSection(x) * hydrostaticSection(t) * crest * (1 - depth * near * near);
}

/** Bulge at a height share `t` in [0, 1] of the pillow; 1 at the belly, 0 at both ties. */
function hydrostaticSection(t: number): number {
	return (t * (1 - t) * (2 - t)) / PEAK;
}

/** Bulge at a width share `x` in [0, 1] of the pillow. */
function crossSection(x: number): number {
	return 4 * x * (1 - x);
}

/** Partial derivatives of the bulge by the width share and by the height share. */
export function bulgeSlope(
	shape: PillowShape,
	x: number,
	t: number
): readonly [across: number, up: number] {
	const across = pillowBulge(shape, x + STEP, t) - pillowBulge(shape, x - STEP, t);
	const up = pillowBulge(shape, x, t + STEP) - pillowBulge(shape, x, t - STEP);
	return [across / (2 * STEP), up / (2 * STEP)];
}
