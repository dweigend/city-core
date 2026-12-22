/** Parameter descriptors (A8 cadence), validation and interpolation of Spectrum coordinates. */

import type { EnvelopeAttributes } from '../../envelope/envelope-scope.ts';
import {
	extractCoordinates,
	type GrammarSchema,
	lerpCoordinates,
	numberParam,
	validateCoordinates
} from '../facade/facade-schema.ts';
import type { FacadeParameterDescriptor } from '../facade/facade-types.ts';
import { SPECTRUM_DEFAULTS, type SpectrumParams } from './spectrum-params.ts';

const UNIT = [0, 1] as const;
const SIGNED = [-1, 1] as const;

/** Name, defaults and descriptors of every coordinate. Only `chroma` never touches geometry. */
export const SPECTRUM_SCHEMA = Object.freeze({
	name: 'spectrum',
	defaults: SPECTRUM_DEFAULTS,
	parameters: Object.freeze({
		bayWidth: numberParam('Bay width (m)', [1.2, 4.5], 'layout'),
		stagger: numberParam('Row stagger', UNIT, 'layout'),
		relief: numberParam('Relief', SIGNED, 'geometry'),
		taper: numberParam('Taper', UNIT, 'geometry'),
		hollow: numberParam('Opening', UNIT, 'geometry'),
		round: numberParam('Roundness', UNIT, 'geometry'),
		turn: numberParam('Turn', UNIT, 'geometry'),
		bend: numberParam('Bend', SIGNED, 'geometry'),
		gap: numberParam('Gap', [0, 0.35], 'geometry', 0.005),
		variation: numberParam('Variation', UNIT, 'geometry'),
		chroma: numberParam('Chroma', UNIT, 'uniform')
	} satisfies Record<keyof SpectrumParams, FacadeParameterDescriptor>)
}) satisfies GrammarSchema<SpectrumParams>;

/** Rejects unknown keys and out-of-range values with `RangeError`. */
export function validateSpectrum(patch: unknown): asserts patch is Partial<SpectrumParams> {
	validateCoordinates(SPECTRUM_SCHEMA, patch);
}

/** Reads complete coordinates from Envelope params, ignoring unrelated grammar parameters. */
export function extractSpectrum(attrs: EnvelopeAttributes): SpectrumParams {
	return extractCoordinates<SpectrumParams>(SPECTRUM_SCHEMA, attrs);
}

/** Interpolates two coordinate sets; `t` is clamped to [0, 1]. */
export function lerpSpectrum(
	a: Readonly<SpectrumParams>,
	b: Readonly<SpectrumParams>,
	t: number
): SpectrumParams {
	return lerpCoordinates<SpectrumParams>(SPECTRUM_SCHEMA, a, b, t);
}
