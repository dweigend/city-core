/** Plans equal walls of one tier once, with a seed that no single wall owns. */

import type { Vector2 } from 'three/src/math/Vector2.js';
import { hashSeed } from '../../../seeded-random.ts';
import type { BrutalistTier } from '../core/brutalist-tier.ts';
import type { PatternChart, WallPattern } from './pattern-types.ts';

/**
 * Plans equal walls of a tier once. Their common seed comes from the tier, not from the first wall
 * of its kind, so no wall depends on a sibling (A6).
 */
export function sharedPlans(tier: BrutalistTier, pattern: WallPattern): WallPattern {
	const plans = new Map<string, Vector2[][]>();
	const seed = hashSeed(tier.seed, 'cell-walls', tier.key);
	return (chart, design) => {
		const key = planKey(chart);
		const plan = plans.get(key) ?? pattern({ ...chart, seed }, design);
		plans.set(key, plan);
		return plan;
	};
}

/** All other chart values are equal within one tier. */
function planKey({ width, left, right }: PatternChart): string {
	return `${width}/${left}/${right}`;
}
