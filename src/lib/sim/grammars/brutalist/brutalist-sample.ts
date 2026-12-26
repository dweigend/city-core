/** Rolls coherent Brutalist designs deterministically from one seed (A6). */

import { hashSeed, resolveSeed } from '../../seeded-random.ts';
import { BRUTALIST_SYSTEMS, type BrutalistParams } from './brutalist-params.ts';
import { BRUTALIST_PRESETS } from './brutalist-presets.ts';
import { lerpBrutalist } from './brutalist-schema.ts';

const STEPS = 101;

/**
 * Blends two curated designs of one system, so proportions stay coherent, and takes the surface of
 * a curated design of any system.
 *
 * @param roll - Unsigned 32-bit integer; equal rolls give equal designs.
 * @throws RangeError for any other value.
 */
export function sampleBrutalist(roll: number): BrutalistParams {
	if (typeof roll !== 'number') {
		throw new RangeError('Brutalist roll must be an unsigned 32-bit integer');
	}
	const seed = resolveSeed(roll);
	const rollOf = (key: string, count: number) => hashSeed(seed, 'brutalist-design', key) % count;
	const pick = <Value>(key: string, values: readonly Value[]) => values[rollOf(key, values.length)];
	const designs: readonly BrutalistParams[] = Object.values(BRUTALIST_PRESETS);
	const system = pick('system', BRUTALIST_SYSTEMS);
	const family = designs.filter((design) => design.system === system);
	const first = pick('first', family);
	const others = family.filter((design) => design !== first);
	const second = others.length > 0 ? pick('second', others) : first;
	const blend = rollOf('blend', STEPS) / (STEPS - 1);
	const { finish, tone, glow, glass } = pick('surface', designs);
	return { ...lerpBrutalist(first, second, blend), finish, tone, glow, glass };
}
