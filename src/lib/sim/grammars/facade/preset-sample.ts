/** Seeded designs of continuous grammars whose presets blend into each other (A6). */

import { hashSeed, resolveSeed } from '../../seeded-random.ts';
import type { CoordinateGrammar, GrammarPlan } from './facade-types.ts';

const BLEND_STEPS = 101;

/** What the sampler needs of a grammar. */
type BlendableGrammar<Params extends object> = Pick<
	CoordinateGrammar<Params, string, GrammarPlan>,
	'name' | 'presets' | 'lerp'
>;

/**
 * Blends two different presets, so every rolled design stays between curated ones.
 *
 * @param roll - Unsigned 32-bit integer; equal rolls give equal designs.
 * @throws RangeError for any other value.
 */
export function samplePresetBlend<Params extends object>(
	{ name, presets, lerp }: BlendableGrammar<Params>,
	roll: number
): Params {
	if (typeof roll !== 'number') {
		throw new RangeError(`The ${name} roll must be an unsigned 32-bit integer`);
	}
	const seed = resolveSeed(roll);
	const rollOf = (key: string, count: number) => hashSeed(seed, `${name}-design`, key) % count;
	const designs: readonly Readonly<Params>[] = Object.values(presets);
	const first = rollOf('first', designs.length);
	const second = (first + 1 + rollOf('second', designs.length - 1)) % designs.length;
	const blend = rollOf('blend', BLEND_STEPS) / (BLEND_STEPS - 1);
	return lerp(designs[first], designs[second], blend);
}
