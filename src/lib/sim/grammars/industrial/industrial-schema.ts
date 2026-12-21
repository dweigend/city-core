/** A8 cadence, boundary validation and extraction of industrial coordinates. */

import type { EnvelopeAttributes } from '../../envelope/envelope-scope.ts';
import type {
	FacadeBooleanParameter,
	FacadeChoiceParameter,
	FacadeParameterDescriptor
} from '../facade/facade-types.ts';
import {
	INDUSTRIAL_DEFAULTS,
	INDUSTRIAL_OPTIONS,
	INDUSTRIAL_RANGES,
	type IndustrialParams
} from './industrial-params.ts';

/** Control descriptors for each industrial coordinate. */
export const INDUSTRIAL_PARAMETERS = Object.freeze({
	cladding: choice('Cladding', 'cladding', 'uniform'),
	palette: choice('Palette', 'palette', 'uniform'),
	structure: choice('Structure', 'structure', 'layout'),
	openings: choice('Openings', 'openings', 'layout'),
	zoning: choice('Zoning', 'zoning', 'layout'),
	glass: choice('Glass', 'glass', 'geometry'),
	bayWidth: Object.freeze({
		label: 'Bay width (m)',
		type: 'number',
		range: INDUSTRIAL_RANGES.bayWidth,
		step: 0.1,
		cadence: 'layout'
	}),
	truss: choice('Truss', 'truss', 'geometry'),
	pipes: choice('Pipes', 'pipes', 'geometry'),
	shaft: choice('Shaft', 'shaft', 'geometry'),
	shaftSide: choice('Shaft side', 'shaftSide', 'geometry'),
	catwalk: choice('Catwalk', 'catwalk', 'geometry'),
	canopy: toggle('Canopy'),
	louvers: toggle('Louvers'),
	crown: choice('Crown', 'crown', 'layout')
} satisfies Record<keyof IndustrialParams, FacadeParameterDescriptor>);

/** Rejects unknown keys and invalid values in an authored coordinate patch. */
export function validateIndustrial(patch: unknown): asserts patch is Partial<IndustrialParams> {
	if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
		throw new RangeError('Industrial params must be a plain object');
	}
	for (const [key, value] of Object.entries(patch)) {
		if (!Object.hasOwn(INDUSTRIAL_PARAMETERS, key)) {
			throw new RangeError(`Unknown industrial parameter '${key}'`);
		}
		validateValue(key as keyof IndustrialParams, value);
	}
}

/** Reads known coordinates from Envelope attributes and fills missing values from defaults. */
export function extractIndustrial(attrs: EnvelopeAttributes): IndustrialParams {
	const patch = Object.fromEntries(
		Object.entries(attrs).filter(([key]) => Object.hasOwn(INDUSTRIAL_PARAMETERS, key))
	);
	validateIndustrial(patch);
	return { ...INDUSTRIAL_DEFAULTS, ...patch };
}

function choice(
	label: string,
	key: keyof typeof INDUSTRIAL_OPTIONS,
	cadence: FacadeChoiceParameter['cadence']
): FacadeChoiceParameter {
	return Object.freeze({ label, type: 'choice', cadence, options: INDUSTRIAL_OPTIONS[key] });
}

function toggle(label: string): FacadeBooleanParameter {
	return Object.freeze({
		label,
		type: 'boolean',
		cadence: 'geometry',
		range: Object.freeze([0, 1] as const),
		step: 1
	});
}

function validateValue(key: keyof IndustrialParams, value: unknown): void {
	const spec = INDUSTRIAL_PARAMETERS[key];
	switch (spec.type) {
		case 'choice':
			if (typeof value === 'string' && spec.options.includes(value)) return;
			throw new RangeError(`Industrial ${key} must be one of: ${spec.options.join(', ')}`);
		case 'number': {
			const [min, max] = spec.range;
			if (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max)
				return;
			throw new RangeError(`Industrial ${key} must be a finite number in [${min}, ${max}]`);
		}
		case 'boolean':
			if (typeof value === 'boolean') return;
			throw new RangeError(`Industrial ${key} must be boolean`);
	}
}
