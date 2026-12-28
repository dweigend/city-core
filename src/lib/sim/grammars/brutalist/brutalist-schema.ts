/** Parameter descriptors and strict validation for Brutalist facade coordinates. */

import type { EnvelopeAttributes } from '../../envelope/envelope-scope.ts';
import {
	choiceParam,
	coordinateFunctions,
	type GrammarSchema,
	numberParam,
	validateCoordinates
} from '../facade/facade-schema.ts';
import {
	BRUTALIST_FINISHES,
	BRUTALIST_PATTERNS,
	BRUTALIST_SYSTEMS,
	type BrutalistParams
} from './brutalist-params.ts';
import { BRUTALIST_PRESETS } from './brutalist-presets.ts';

/** Label, range and update cadence of each authored coordinate. */
export const BRUTALIST_SCHEMA = Object.freeze({
	name: 'brutalist',
	defaults: BRUTALIST_PRESETS.monolith as Readonly<BrutalistParams>,
	parameters: Object.freeze({
		system: choiceParam('System', BRUTALIST_SYSTEMS, 'layout'),
		bay: numberParam('Bay (m)', [3.2, 9.6], 'layout', 0.1),
		order: numberParam('Order (storeys)', [1, 6], 'layout', 1),
		depth: numberParam('Depth (m)', [0.4, 2.4], 'geometry', 0.05),
		solid: numberParam('Solid share', [0.35, 0.85], 'geometry'),
		gradient: numberParam('Upward gradient', [-1, 1], 'geometry'),
		base: choiceParam('Base', ['battered', 'piers', 'arcade'], 'layout'),
		crown: numberParam('Crown (m)', [1.2, 6], 'layout', 0.1),
		cores: numberParam('Service cores', [0, 2], 'layout', 1),
		cut: numberParam('Architectural cuts', [0, 3], 'layout', 1),
		latitude: numberParam('Latitude (°)', [-60, 60], 'geometry', 1),
		azimuth: numberParam('Azimuth (°)', [0, 360], 'geometry', 1),
		pattern: choiceParam('Pattern', BRUTALIST_PATTERNS, 'layout'),
		splay: numberParam('Hoods (−) or splayed reveals (+)', [-1, 1.5], 'geometry'),
		finish: choiceParam('Finish', BRUTALIST_FINISHES, 'uniform'),
		tone: numberParam('Tone', [0, 1], 'uniform'),
		glow: numberParam('Lit floors', [0, 0.3], 'uniform'),
		glass: choiceParam('Glass', ['opaque', 'mixed'], 'uniform')
	})
}) satisfies GrammarSchema<BrutalistParams>;

const INTEGER_KEYS = ['order', 'cores', 'cut'] as const;
const coordinates = coordinateFunctions<BrutalistParams>(BRUTALIST_SCHEMA);

/** Throws RangeError for invalid values, unknown keys or fractional discrete coordinates. */
export function validateBrutalist(patch: unknown): asserts patch is Partial<BrutalistParams> {
	validateCoordinates<BrutalistParams>(BRUTALIST_SCHEMA, patch);
	validateIntegers(patch);
}

/** Completes authored coordinates, ignoring unrelated Envelope attributes. */
export function extractBrutalist(attrs: EnvelopeAttributes): BrutalistParams {
	const params = coordinates.extract(attrs);
	validateIntegers(params);
	return params;
}

/**
 * Interpolates two designs with `t` clamped to [0, 1]. Whole-number coordinates round to the nearest
 * integer and choices change at the midpoint.
 *
 * @throws RangeError for a non-finite `t` or an invalid design.
 */
export function lerpBrutalist(
	a: Readonly<BrutalistParams>,
	b: Readonly<BrutalistParams>,
	t: number
): BrutalistParams {
	const [from, to] = [a, b].map((design) =>
		extractBrutalist(design as object as EnvelopeAttributes)
	);
	const mixed = coordinates.lerp(from, to, t);
	const whole = INTEGER_KEYS.map((key) => [key, Math.round(mixed[key])]);
	return { ...mixed, ...Object.fromEntries(whole) };
}

function validateIntegers(patch: Partial<BrutalistParams>): void {
	for (const key of INTEGER_KEYS) {
		if (Object.hasOwn(patch, key) && !Number.isInteger(patch[key])) {
			throw new RangeError(`Brutalist ${key} must be an integer`);
		}
	}
}
