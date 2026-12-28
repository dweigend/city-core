/** Parameter descriptors, strict validation and interpolation of eco designs. */

import type { EnvelopeAttributes } from '../../envelope/envelope-scope.ts';
import {
	choiceParam,
	coordinateFunctions,
	type GrammarSchema,
	numberParam,
	validateCoordinates
} from '../facade/facade-schema.ts';
import {
	ECO_BASES,
	ECO_CROWNS,
	ECO_DEFAULTS,
	ECO_FIELDS,
	ECO_FINISHES,
	ECO_PATTERNS,
	ECO_SYSTEMS,
	type EcoParams
} from './eco-params.ts';

/** Label, range and A8 cadence of every authored eco parameter. */
export const ECO_SCHEMA = Object.freeze({
	name: 'eco',
	defaults: ECO_DEFAULTS,
	parameters: Object.freeze({
		system: choiceParam('System', ECO_SYSTEMS, 'layout'),
		pattern: choiceParam('Pattern', ECO_PATTERNS, 'layout'),
		field: choiceParam('Field', ECO_FIELDS, 'geometry'),
		bay: numberParam('Bay (m)', [3, 9], 'layout', 0.1),
		order: numberParam('Order (storeys)', [1, 4], 'layout', 1),
		depth: numberParam('Depth (m)', [0.3, 2.4], 'geometry', 0.05),
		solid: numberParam('Solid share', [0.25, 0.85], 'geometry'),
		activity: numberParam('Activity', [0, 1], 'geometry'),
		greenery: numberParam('Greenery', [0, 1], 'geometry'),
		gradient: numberParam('Gradient', [-1, 1], 'geometry'),
		base: choiceParam('Base', ECO_BASES, 'layout'),
		crown: choiceParam('Crown', ECO_CROWNS, 'layout'),
		azimuth: numberParam('Azimuth (°)', [0, 360], 'geometry', 1),
		finish: choiceParam('Finish', ECO_FINISHES, 'uniform'),
		tone: numberParam('Tone', [0, 1], 'uniform'),
		glow: numberParam('Glow', [0, 0.3], 'uniform')
	})
}) satisfies GrammarSchema<EcoParams>;

const coordinates = coordinateFunctions<EcoParams>(ECO_SCHEMA);

/**
 * Rejects untrusted partial parameters.
 *
 * @throws RangeError for unknown keys, values outside their contract or a fractional `order`.
 */
export function validateEco(patch: unknown): asserts patch is Partial<EcoParams> {
	validateCoordinates<EcoParams>(ECO_SCHEMA, patch);
	if (Object.hasOwn(patch, 'order')) assertWholeOrder(patch.order);
}

/**
 * Reads complete eco coordinates from Envelope params, ignoring unrelated keys.
 *
 * @throws RangeError when a known key breaks its contract.
 */
export function extractEco(attrs: EnvelopeAttributes): EcoParams {
	const params = coordinates.extract(attrs);
	assertWholeOrder(params.order);
	return params;
}

/**
 * Interpolates two eco designs with `t` clamped to `[0, 1]`. `order` rounds to the nearest integer
 * and choices switch at the midpoint.
 */
export function lerpEco(a: Readonly<EcoParams>, b: Readonly<EcoParams>, t: number): EcoParams {
	validateEco(a);
	validateEco(b);
	const mixed = coordinates.lerp(extractEco(a), extractEco(b), t);
	return { ...mixed, order: Math.round(mixed.order) };
}

function assertWholeOrder(order: unknown): void {
	if (!Number.isInteger(order)) throw new RangeError('Eco order must be an integer');
}
