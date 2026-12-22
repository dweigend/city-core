/** Parameter descriptors (A8 cadence), validation and interpolation of historic coordinates. */

import {
	booleanParam,
	coordinateFunctions,
	type GrammarSchema,
	numberParam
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

/** `validate`, `extract` and `lerp` of the historic coordinates. */
export const historicCoordinates = coordinateFunctions<HistoricParams>(HISTORIC_SCHEMA);
