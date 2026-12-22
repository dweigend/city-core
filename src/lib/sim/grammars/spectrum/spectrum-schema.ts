/** Parameter descriptors (A8 cadence), validation and interpolation of Spectrum coordinates. */

import { coordinateFunctions, type GrammarSchema, numberParam } from '../facade/facade-schema.ts';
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

/** `validate`, `extract` and `lerp` of the Spectrum coordinates. */
export const spectrumCoordinates = coordinateFunctions<SpectrumParams>(SPECTRUM_SCHEMA);

/** Reads complete coordinates from Envelope params, ignoring unrelated grammar parameters. */
export const extractSpectrum = spectrumCoordinates.extract;
