/** Public `grammars.spectrum` namespace: one continuous field of parametric facade cells. */

import type { RuleMap } from '../../envelope/grammar-rules.ts';
import { validateRules } from '../../envelope/grammar-validate.ts';
import {
	extractSpectrum,
	SPECTRUM_DEFAULTS,
	SPECTRUM_PARAMETERS,
	SPECTRUM_PRESETS,
	type SpectrumParams,
	type SpectrumPresetName,
	validateSpectrum
} from './spectrum-params.ts';

/** Envelope inputs of one Spectrum facade; spread into `new Envelope({...})`. */
export interface SpectrumPlan {
	/** Clears the mesh grammar of an Envelope that switches to these rules. */
	readonly facade: undefined;
	readonly floorHeight: number;
	readonly params: Readonly<SpectrumParams & { bayWidth: number; staggerShift: number }>;
	readonly rules: RuleMap;
}

/** Tiles walls and roofs of any volume with `spectrum` parts. */
const RULES: RuleMap = validateRules({
	Wall: {
		repeat: 'y',
		stations: true,
		index: 'floor',
		parts: [['Floor', { attr: 'floorHeight' }]]
	},
	Roof: { repeat: 'y', index: 'floor', parts: [['Floor', { attr: 'floorHeight' }]] },
	Floor: {
		repeat: 'x',
		index: 'bay',
		margin: 'Bay',
		stagger: { param: 'staggerShift' },
		parts: [['Bay', { param: 'bayWidth' }]]
	},
	Bay: { part: 'spectrum' }
});

/** Fewest and most profile rings of a sphere that carries Spectrum cells. */
const SPHERE_RINGS = [10, 48] as const;

/** Continuous grammar of tilted, hollow and rounded cells. Its parts live in the Envelope rules. */
export const spectrum = Object.freeze({
	name: 'spectrum',
	/** Coordinates used for every unset value. */
	defaults: SPECTRUM_DEFAULTS,
	/** Label, range, step and A8 cadence per coordinate. */
	parameters: SPECTRUM_PARAMETERS,
	/** Nine reference facades; any pair interpolates. */
	presets: SPECTRUM_PRESETS,
	/** Throws `RangeError` for unknown keys or out-of-range values. */
	validate: validateSpectrum,
	/** Reads complete coordinates from Envelope params. */
	extract: extractSpectrum,
	resolve,
	sphereRings
});

/** Resolves a preset name or coordinate patch into Envelope inputs. */
function resolve(input: SpectrumPresetName | Partial<SpectrumParams> = {}): SpectrumPlan {
	if (typeof input === 'string' && !Object.hasOwn(SPECTRUM_PRESETS, input))
		throw new RangeError(`Unknown Spectrum preset '${input}'`);
	const patch = typeof input === 'string' ? SPECTRUM_PRESETS[input] : input;
	validateSpectrum(patch);
	const params = { ...SPECTRUM_DEFAULTS, ...patch };
	const { cellScale, stagger } = params;
	return Object.freeze({
		facade: undefined,
		floorHeight: cellScale,
		params: Object.freeze({
			...params,
			bayWidth: cellScale,
			staggerShift: 0.5 * stagger * cellScale
		}),
		rules: RULES
	});
}

/** Number of sphere rings whose meridian pitch matches the cell scale. */
function sphereRings(radius: number, cellScale: number): number {
	const [fewest, most] = SPHERE_RINGS;
	return Math.min(most, Math.max(fewest, Math.round((Math.PI * radius) / cellScale)));
}
