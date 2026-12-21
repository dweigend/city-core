/** Style coordinates of the Spectrum grammar: bounds, cadence, presets and validation. */

import type { EnvelopeAttributes } from '../../envelope/envelope-scope.ts';
import { isPlainRecord } from '../../value-validation.ts';
import type { FacadeNumberParameter } from '../facade/facade-types.ts';

/** Continuous coordinates for geometry and live shading. */
export interface SpectrumParams {
	/** Floor and bay pitch in meters. */
	cellScale: number;
	/** Odd-row offset as a share of half a pitch. */
	stagger: number;
	/** Signed cell relief. */
	relief: number;
	/** Lip contraction or cove curvature. */
	taper: number;
	/** Slit and aperture opening. */
	hollow: number;
	/** Contour shape from square to round. */
	round: number;
	/** Yaw as a share of 78 degrees. */
	turn: number;
	/** Pitch as a share of 38 degrees, positive down. */
	bend: number;
	/** Footprint inset as a share of the cell radius. */
	gap: number;
	/** Seeded cell-to-cell variation. */
	variation: number;
	/** Live saturation of the mineral and lining colors. */
	chroma: number;
}

/** Label, bounds, step and cadence of each coordinate. Only `chroma` never touches geometry. */
export const SPECTRUM_PARAMETERS: Readonly<Record<keyof SpectrumParams, FacadeNumberParameter>> =
	Object.freeze({
		cellScale: number('Cell pitch (m)', 1.2, 4.5, 'layout'),
		stagger: number('Row stagger', 0, 1, 'layout'),
		relief: number('Relief', -1, 1, 'geometry'),
		taper: number('Taper', 0, 1, 'geometry'),
		hollow: number('Opening', 0, 1, 'geometry'),
		round: number('Roundness', 0, 1, 'geometry'),
		turn: number('Turn', 0, 1, 'geometry'),
		bend: number('Bend', -1, 1, 'geometry'),
		gap: number('Gap', 0, 0.35, 'geometry', 0.005),
		variation: number('Variation', 0, 1, 'geometry'),
		chroma: number('Chroma', 0, 1, 'uniform')
	});

const KEYS = Object.keys(SPECTRUM_PARAMETERS) as (keyof SpectrumParams)[];

/** Authored positions in the continuous spectrum. */
export const SPECTRUM_PRESETS = Object.freeze({
	'monolith-pods': coordinates([3.2, 0.82, 0.86, 0.48, 0, 0, 0.32, 0, 0.035, 0.28, 0.04]),
	'carved-pastel': coordinates([3.4, 0.34, -0.91, 0.94, 0.22, 0, 0.78, 0, 0.045, 0.75, 0.9]),
	'angled-hoods': coordinates([3.05, 0.62, 0.73, 0.19, 0.85, 0, 0.35, 0, 0.22, 0.6, 0.76]),
	'spike-skin': coordinates([1.85, 0.12, 0.98, 1, 0, 0, 0.21, 0, 0.065, 0, 0.12]),
	'slit-coffers': coordinates([2.35, 0.62, -0.42, 0.34, 0.49, 0, 0.23, 0, 0.12, 0.42, 0.38]),
	'radial-tubes': coordinates([2.2, 0.16, 0.91, 0.07, 0.97, 0, 0.24, 0, 0.28, 0.36, 0.87]),
	'porthole-shell': coordinates([2.35, 0, -0.58, 0.56, 0.8, 1, 0, 0, 0.03, 0.16, 0.48]),
	'wedge-balconies': coordinates([2.35, 0, 0.78, 0.06, 0.78, 0, 0.94, 0, 0.08, 0.65, 0.42]),
	'bent-pods': coordinates([3.1, 0.35, 0.92, 0.14, 0.84, 0.68, 0, 0.78, 0.1, 0.12, 0.82])
});

/** Stable name of a Spectrum preset. */
export type SpectrumPresetName = keyof typeof SPECTRUM_PRESETS;

/** Coordinates used for every unset value. */
export const SPECTRUM_DEFAULTS = SPECTRUM_PRESETS['monolith-pods'];

/** Validates a coordinate patch, rejecting unknown keys and out-of-range values. */
export function validateSpectrum(patch: unknown): asserts patch is Partial<SpectrumParams> {
	if (!isPlainRecord(patch)) throw new RangeError('Spectrum params must be a plain object');
	for (const [key, value] of Object.entries(patch)) {
		if (!Object.hasOwn(SPECTRUM_PARAMETERS, key))
			throw new RangeError(`Unknown Spectrum coordinate '${key}'`);
		validateValue(key as keyof SpectrumParams, value);
	}
}

/** Reads complete coordinates from Envelope params, ignoring unrelated grammar parameters. */
export function extractSpectrum(attrs: EnvelopeAttributes): SpectrumParams {
	const params = { ...SPECTRUM_DEFAULTS };
	for (const key of KEYS) {
		if (!Object.hasOwn(attrs, key)) continue;
		const value = attrs[key];
		validateValue(key, value);
		params[key] = value;
	}
	return params;
}

function validateValue(key: keyof SpectrumParams, value: unknown): asserts value is number {
	const [min, max] = SPECTRUM_PARAMETERS[key].range;
	if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max)
		throw new RangeError(`Spectrum ${key} must be a finite number in [${min}, ${max}]`);
}

function number(
	label: string,
	min: number,
	max: number,
	cadence: FacadeNumberParameter['cadence'],
	step = 0.01
): FacadeNumberParameter {
	const range = Object.freeze([min, max] as const);
	return Object.freeze({ label, type: 'number', range, step, cadence });
}

function coordinates(values: readonly number[]): Readonly<SpectrumParams> {
	return Object.freeze(
		Object.fromEntries(KEYS.map((key, i) => [key, values[i]]))
	) as Readonly<SpectrumParams>;
}
