/** Parameter descriptors (A8 cadence) and validation of industrial coordinates. */

import type { EnvelopeAttributes } from '../../envelope/envelope-scope.ts';
import {
	booleanParam,
	choiceParam,
	extractCoordinates,
	type GrammarSchema,
	numberParam,
	validateCoordinates
} from '../facade/facade-schema.ts';
import type { FacadeParameterDescriptor } from '../facade/facade-types.ts';
import {
	INDUSTRIAL_DEFAULTS,
	type IndustrialParams,
	INDUSTRIAL_OPTIONS as OPTIONS
} from './industrial-params.ts';

/** Name, defaults and descriptors of every industrial coordinate. */
export const INDUSTRIAL_SCHEMA = Object.freeze({
	name: 'industrial',
	defaults: INDUSTRIAL_DEFAULTS,
	parameters: Object.freeze({
		cladding: choiceParam('Cladding', OPTIONS.cladding, 'uniform'),
		palette: choiceParam('Palette', OPTIONS.palette, 'uniform'),
		structure: choiceParam('Structure', OPTIONS.structure, 'layout'),
		openings: choiceParam('Openings', OPTIONS.openings, 'layout'),
		zoning: choiceParam('Zoning', OPTIONS.zoning, 'layout'),
		glass: choiceParam('Glass', OPTIONS.glass, 'geometry'),
		bayWidth: numberParam('Bay width (m)', [2.2, 4.5], 'layout', 0.1),
		truss: choiceParam('Truss', OPTIONS.truss, 'geometry'),
		pipes: choiceParam('Pipes', OPTIONS.pipes, 'geometry'),
		shaft: choiceParam('Shaft', OPTIONS.shaft, 'geometry'),
		shaftSide: choiceParam('Shaft side', OPTIONS.shaftSide, 'geometry'),
		catwalk: choiceParam('Catwalk', OPTIONS.catwalk, 'geometry'),
		canopy: booleanParam('Canopy', 'geometry'),
		louvers: booleanParam('Louvers', 'geometry'),
		crown: choiceParam('Crown', OPTIONS.crown, 'layout'),
		detailLevel: numberParam('Detail level', [0, 1], 'geometry')
	} satisfies Record<keyof IndustrialParams, FacadeParameterDescriptor>)
}) satisfies GrammarSchema<IndustrialParams>;

/** Rejects unknown keys and invalid values with `RangeError`. */
export function validateIndustrial(patch: unknown): void {
	validateCoordinates(INDUSTRIAL_SCHEMA, patch);
}

/** Reads complete coordinates from Envelope params, ignoring unrelated grammar parameters. */
export function extractIndustrial(attrs: EnvelopeAttributes): IndustrialParams {
	return extractCoordinates<IndustrialParams>(INDUSTRIAL_SCHEMA, attrs);
}
