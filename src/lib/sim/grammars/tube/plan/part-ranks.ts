/** Stable rolls and ranks that gate every optional part (A6). */

import { hashSeed } from '../../../seeded-random.ts';
import { clamp } from '../../facade/storey-bays.ts';
import type { TubeTier } from '../core/tube-types.ts';
import { mix } from '../core/vector-math.ts';

/** Position of a part in a rhythmic series. */
export interface SeriesKey {
	/** Kind of the decision; each kind has its own rolls and phase. */
	readonly kind: string;
	/** Stable name of the part within the tier. */
	readonly key: string;
	/** Position in the rhythm. */
	readonly index: number;
}

const GOLDEN = (Math.sqrt(5) - 1) / 2;

/** Repeatable value in `[0, 1)` for a stable `key` within a tier. */
export function rollOf({ seed, volume }: TubeTier, kind: string, key: string | number): number {
	return hashSeed(seed, `tube-${kind}`, `${volume.key}/${key}`) / 0x100000000;
}

/**
 * Uniform rank in `[0, 1)` between pure chance (`order = 0`) and an even low-discrepancy rhythm with
 * a seeded phase (`order = 1`). A part exists while its rank is below the share of its kind, so a
 * moving share adds or removes parts one by one.
 */
export function rankOf(tier: TubeTier, { kind, key, index }: SeriesKey, order: number): number {
	const chance = rollOf(tier, kind, key);
	const rhythm = (rollOf(tier, kind, 'phase') + index * GOLDEN) % 1;
	return mixUniform(chance, rhythm, order);
}

/** Maps `value` from `[from, to]` to `[0, 1]`. */
export function ramp(value: number, from: number, to: number): number {
	return clamp((value - from) / (to - from), 0, 1);
}

/** Mixes two uniform values and maps the result back to a uniform distribution. */
export function mixUniform(first: number, second: number, t: number): number {
	const [low, high] = [Math.min(t, 1 - t), Math.max(t, 1 - t)];
	const sum = mix(first, second, t);
	if (low < 1e-6) return sum;
	if (sum < low) return (sum * sum) / (2 * low * high);
	if (sum < high) return (sum - low / 2) / high;
	return 1 - (1 - sum) ** 2 / (2 * low * high);
}
