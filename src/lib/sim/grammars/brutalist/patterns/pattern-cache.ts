/** Reuses pattern geometry within one tier and bounds the history of expensive pattern solves. */

import type { Vector2 } from 'three/src/math/Vector2.js';
import { hashSeed } from '../../../seeded-random.ts';
import type { BrutalistTier } from '../core/brutalist-tier.ts';
import type { PatternChart, WallPattern } from './pattern-types.ts';

/** Values by key, oldest first. */
export type RecentValues<Value> = Map<string, Value>;

/** Entries kept per store. */
const CAPACITY = 64;

/**
 * Plans equal walls of a tier once. Their common seed comes from the tier, not from the first wall
 * of its kind, so no wall depends on a sibling (A6).
 */
export function sharedPlans(tier: BrutalistTier, pattern: WallPattern): WallPattern {
	const plans = new Map<string, Vector2[][]>();
	const seed = hashSeed(tier.seed, 'cell-walls', tier.key);
	return (chart, design) => {
		const key = planKey(chart);
		const known = plans.get(key);
		if (known) return known;
		const plan = pattern({ ...chart, seed }, design);
		plans.set(key, plan);
		return plan;
	};
}

/** Returns the remembered value of a key or creates it, dropping the oldest one when full. */
export function recall<Value>(store: RecentValues<Value>, key: string, create: () => Value): Value {
	const known = store.get(key);
	if (known !== undefined) return known;
	const value = create();
	if (store.size >= CAPACITY) {
		const [oldest] = store.keys();
		store.delete(oldest);
	}
	store.set(key, value);
	return value;
}

/** All other chart values are equal within one tier. */
function planKey({ width, left, right }: PatternChart): string {
	return `${width}/${left}/${right}`;
}
