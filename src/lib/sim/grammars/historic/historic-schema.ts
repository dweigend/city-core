/** Parameter descriptors (A8 cadence) and boundary validation of historic facade coordinates. */

import type { EnvelopeAttributes } from '../../envelope/envelope-scope.ts';
import { isPlainRecord } from '../../value-validation.ts';
import type { FacadeBooleanParameter, FacadeNumberParameter } from '../facade/facade-types.ts';
import {
	HISTORIC_DEFAULTS,
	HISTORIC_RANGES,
	type HistoricNumberKey,
	type HistoricParams
} from './historic-params.ts';

/** Slider label, step and cadence of each coordinate; `bayScale` and story-driving ones re-layout. */
export const HISTORIC_PARAMETERS: Readonly<Record<HistoricNumberKey, FacadeNumberParameter>> & {
	readonly balconiesEnabled: FacadeBooleanParameter;
} = Object.freeze({
	bayScale: number('Bay pitch (m)', 'bayScale', 0.05, 'layout'),
	hierarchy: number('Story hierarchy', 'hierarchy', 0.01, 'layout'),
	arch: number('Window arch', 'arch', 0.01, 'geometry'),
	orderSpan: number('Giant order', 'orderSpan', 0.01, 'layout'),
	surround: number('Surrounds', 'surround', 0.01, 'geometry'),
	projection: number('Projection', 'projection', 0.01, 'layout'),
	balcony: number('Balcony', 'balcony', 0.01, 'geometry'),
	cornice: number('Cornice', 'cornice', 0.01, 'layout'),
	gable: number('Gable', 'gable', 0.01, 'geometry'),
	lattice: number('Lattice', 'lattice', 0.01, 'geometry'),
	craft: number('Carpentry', 'craft', 0.01, 'geometry'),
	banding: number('Banding', 'banding', 0.01, 'layout'),
	warmth: number('Warmth', 'warmth', 0.01, 'uniform'),
	variation: number('Bay variation', 'variation', 0.01, 'geometry'),
	detailLevel: number('Detail level', 'detailLevel', 0.01, 'layout'),
	balconiesEnabled: Object.freeze({
		label: 'Balconies',
		type: 'boolean',
		range: Object.freeze([0, 1] as const),
		step: 1,
		cadence: 'geometry'
	}),
	balconyDistribution: number('Balcony spread', 'balconyDistribution', 0.01, 'geometry')
});

/**
 * Validates a coordinate patch, rejecting unknown keys and out-of-range values.
 *
 * @param patch - Untrusted partial coordinates.
 * @throws RangeError naming the offending key and its contract.
 */
export function validateHistoric(patch: unknown): asserts patch is Partial<HistoricParams> {
	if (!isPlainRecord(patch)) {
		throw new RangeError('Historic params must be a plain object');
	}
	for (const [key, value] of Object.entries(patch)) {
		if (!Object.hasOwn(HISTORIC_PARAMETERS, key)) {
			throw new RangeError(`Unknown historic parameter '${key}'`);
		}
		validateValue(key as keyof HistoricParams, value);
	}
}

/**
 * Reads historic coordinates from Envelope attributes, falling back to defaults and ignoring
 * unrelated grammar parameters.
 *
 * @param attrs - Envelope params, e.g. `envelope.params`.
 * @returns A complete validated coordinate set.
 * @throws RangeError when a present coordinate violates its contract.
 */
export function extractHistoric(attrs: EnvelopeAttributes): HistoricParams {
	const result: HistoricParams = { ...HISTORIC_DEFAULTS };
	const target = result as unknown as Record<string, unknown>;
	for (const key of Object.keys(HISTORIC_PARAMETERS) as (keyof HistoricParams)[]) {
		if (!Object.hasOwn(attrs, key)) continue;
		validateValue(key, attrs[key]);
		target[key] = attrs[key];
	}
	return result;
}

function validateValue(key: keyof HistoricParams, value: unknown): void {
	if (key === 'balconiesEnabled') {
		if (typeof value !== 'boolean')
			throw new RangeError('Historic balconiesEnabled must be boolean');
		return;
	}
	const [min, max] = HISTORIC_RANGES[key];
	if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
		throw new RangeError(`Historic ${key} must be a finite number in [${min}, ${max}]`);
	}
}

function number(
	label: string,
	key: HistoricNumberKey,
	step: number,
	cadence: FacadeNumberParameter['cadence']
): FacadeNumberParameter {
	return Object.freeze({ label, type: 'number', range: HISTORIC_RANGES[key], step, cadence });
}
