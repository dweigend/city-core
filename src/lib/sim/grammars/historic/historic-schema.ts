/** Parameter descriptors (A8 cadence), validation and interpolation of historic coordinates. */

import type { EnvelopeAttributes } from '../../envelope/envelope-scope.ts';
import {
	booleanParam,
	extractCoordinates,
	type GrammarSchema,
	lerpCoordinates,
	numberParam,
	validateCoordinates
} from '../facade/facade-schema.ts';
import type { FacadeParameterDescriptor } from '../facade/facade-types.ts';
import { HISTORIC_DEFAULTS, type HistoricParams } from './historic-params.ts';

const UNIT = [0, 1] as const;

/** Name, defaults and descriptors; `bayWidth` and story-driving coordinates re-layout. */
export const HISTORIC_SCHEMA = Object.freeze({
	name: 'historic',
	defaults: HISTORIC_DEFAULTS,
	parameters: Object.freeze({
		bayWidth: numberParam('Bay width (m)', [2, 4.6], 'layout', 0.05),
		hierarchy: numberParam('Story hierarchy', UNIT, 'layout'),
		arch: numberParam('Window arch', UNIT, 'geometry'),
		orderSpan: numberParam('Giant order', UNIT, 'layout'),
		surround: numberParam('Surrounds', UNIT, 'geometry'),
		projection: numberParam('Projection', UNIT, 'layout'),
		balconyDepth: numberParam('Balcony depth', UNIT, 'geometry'),
		cornice: numberParam('Cornice', UNIT, 'layout'),
		gable: numberParam('Gable', UNIT, 'geometry'),
		lattice: numberParam('Lattice', UNIT, 'geometry'),
		craft: numberParam('Carpentry', UNIT, 'geometry'),
		banding: numberParam('Banding', UNIT, 'layout'),
		warmth: numberParam('Warmth', UNIT, 'uniform'),
		variation: numberParam('Variation', UNIT, 'geometry'),
		detailLevel: numberParam('Detail level', UNIT, 'layout'),
		balconies: booleanParam('Balconies', 'geometry'),
		balconySpread: numberParam('Balcony spread', UNIT, 'geometry')
	} satisfies Record<keyof HistoricParams, FacadeParameterDescriptor>)
}) satisfies GrammarSchema<HistoricParams>;

/** Rejects unknown keys and out-of-range values with `RangeError`. */
export function validateHistoric(patch: unknown): asserts patch is Partial<HistoricParams> {
	validateCoordinates(HISTORIC_SCHEMA, patch);
}

/** Reads complete coordinates from Envelope params, ignoring unrelated grammar parameters. */
export function extractHistoric(attrs: EnvelopeAttributes): HistoricParams {
	return extractCoordinates<HistoricParams>(HISTORIC_SCHEMA, attrs);
}

/** Interpolates two coordinate sets; `t` is clamped to [0, 1] and `balconies` switches midway. */
export function lerpHistoric(
	a: Readonly<HistoricParams>,
	b: Readonly<HistoricParams>,
	t: number
): HistoricParams {
	return lerpCoordinates<HistoricParams>(HISTORIC_SCHEMA, a, b, t);
}
