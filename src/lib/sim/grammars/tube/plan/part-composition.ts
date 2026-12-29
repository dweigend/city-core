/** Seeded compositions that arrange braces and rooms into one legible figure per building. */

import type { TubeTier, TubeWall } from '../core/tube-types.ts';
import { mix } from '../core/vector-math.ts';
import { mixUniform, rollOf } from './part-ranks.ts';

/** Strength of a figure against the single ranks of its parts. */
const WEIGHT = 0.6;
/** Rank of a part at `u` along its wall and `v` up the tier; low ranks appear first. */
type Figure = (u: number, v: number, roll: number) => number;

const FIGURES: readonly Figure[] = [
	// Upright stack around a seeded axis.
	(u, _v, roll) => {
		const axis = mix(0.1, 0.9, roll);
		return Math.abs(u - axis) / Math.max(axis, 1 - axis);
	},
	// Steps that climb around the building.
	(u, v, roll) => ((((roll < 0.5 ? u : -u) + v + roll) % 1) + 1) % 1,
	// Heavy top.
	(_u, v) => 1 - v,
	// Heavy base.
	(_u, v) => v
];

/**
 * Bends the rank of a part toward the figure of its building; one of five seeds keeps the scattered
 * single ranks. `x` is in meters along the wall, `v` in `[0, 1]` up the tier.
 */
export function composedRank(
	tier: TubeTier,
	kind: string,
	wall: TubeWall,
	[x, v]: readonly [x: number, v: number],
	rank: number
): number {
	const choice = Math.floor(rollOf(tier, 'figure', kind) * (FIGURES.length + 1));
	const figure = FIGURES[choice];
	if (!figure) return rank;
	const u = wall.facets > 1 ? wall.edgeIndex / wall.facets : x / wall.width;
	return mixUniform(rank, figure(u, v, rollOf(tier, 'figure-place', kind)), WEIGHT);
}
