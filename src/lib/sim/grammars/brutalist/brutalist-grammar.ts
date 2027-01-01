/** Public headless grammar for seventeen cast-concrete facade systems on any Envelope volume. */

import { hashSeed, resolveSeed } from '../../seeded-random.ts';
import { schemaGeometryKey } from '../facade/facade-geometry-key.ts';
import { facadeBuilder, resolveFacade } from '../facade/facade-schema.ts';
import type { FacadeGrammar, FacadePlan } from '../facade/facade-types.ts';
import { buildBrutalist } from './brutalist-build.ts';
import { BRUTALIST_SYSTEMS, type BrutalistParams } from './brutalist-params.ts';
import { BRUTALIST_PRESETS, type BrutalistPresetName } from './brutalist-presets.ts';
import {
	BRUTALIST_SCHEMA,
	extractBrutalist,
	lerpBrutalist,
	validateBrutalist
} from './brutalist-schema.ts';

const BLEND_STEPS = 101;

/** Brutalist parameters, plans, and the headless Brutalist mesh builder. */
export const brutalist = Object.freeze({
	...BRUTALIST_SCHEMA,
	presets: BRUTALIST_PRESETS,
	validate: validateBrutalist,
	extract: extractBrutalist,
	/** Interpolates two designs into a valid one; `t` is clamped to [0, 1]. */
	lerp: lerpBrutalist,
	sample,
	resolve,
	/** Builds the opaque and glass streams of an Envelope. */
	build: facadeBuilder<BrutalistParams>(
		'brutalist',
		{ validate: validateBrutalist, extract: extractBrutalist },
		buildBrutalist,
		['accent', 'plinth', 'spandrel']
	),
	/** Live finishes keep the key, so they never rebuild meshes. */
	geometryKey: schemaGeometryKey<BrutalistParams>(BRUTALIST_SCHEMA, extractBrutalist)
}) satisfies FacadeGrammar<BrutalistParams, BrutalistPresetName>;

/** Resolves a frozen preset or validated patch into authored Envelope inputs. */
function resolve(input: BrutalistPresetName | Partial<BrutalistParams> = {}): FacadePlan {
	if (typeof input !== 'string') validateBrutalist(input);
	return resolveFacade<BrutalistParams, BrutalistPresetName>(
		BRUTALIST_SCHEMA,
		BRUTALIST_PRESETS,
		input
	);
}

/**
 * Blends two curated designs of one system, so proportions stay coherent, and takes the surface of
 * a curated design of any system.
 *
 * @param roll - Unsigned 32-bit integer; equal rolls give equal designs.
 * @throws RangeError for any other value.
 */
function sample(roll: number): BrutalistParams {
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
	const blend = rollOf('blend', BLEND_STEPS) / (BLEND_STEPS - 1);
	const { finish, tone, glow, glass } = pick('surface', designs);
	return { ...lerpBrutalist(first, second, blend), finish, tone, glow, glass };
}
