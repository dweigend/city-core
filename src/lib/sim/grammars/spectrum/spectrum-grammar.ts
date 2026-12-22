/** Public `grammars.spectrum` namespace: one continuous field of parametric facade cells. */

import type { RuleMap } from '../../envelope/grammar-rules.ts';
import { validateRules } from '../../envelope/grammar-validate.ts';
import { resolvePresetOrPatch } from '../facade/facade-schema.ts';
import type { CoordinateGrammar, GrammarPlan } from '../facade/facade-types.ts';
import type { SpectrumParams } from './spectrum-params.ts';
import { SPECTRUM_PRESETS, type SpectrumPresetName } from './spectrum-presets.ts';
import {
	extractSpectrum,
	lerpSpectrum,
	SPECTRUM_SCHEMA,
	validateSpectrum
} from './spectrum-schema.ts';

/** Envelope inputs of one Spectrum facade; spread into `new Envelope({...})`. */
export interface SpectrumPlan extends GrammarPlan {
	/** Clears the mesh grammar of an Envelope that switches to these rules. */
	readonly facade: undefined;
	/** Equals `params.bayWidth`, so cells stay square. */
	readonly floorHeight: number;
	/** Coordinates plus the odd-row offset in meters that the rules read. */
	readonly params: Readonly<SpectrumParams & { staggerShift: number }>;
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
	...SPECTRUM_SCHEMA,
	/** Nine reference facades; any pair interpolates. */
	presets: SPECTRUM_PRESETS,
	/** Throws `RangeError` for unknown keys or out-of-range values. */
	validate: validateSpectrum,
	/** Reads complete coordinates from Envelope params. */
	extract: extractSpectrum,
	/** Interpolates two coordinate sets; `t` is clamped to [0, 1]. */
	lerp: lerpSpectrum,
	resolve,
	sphereRings
}) satisfies CoordinateGrammar<SpectrumParams, SpectrumPresetName, SpectrumPlan>;

/**
 * Resolves a preset name or coordinate patch into Envelope inputs.
 *
 * @param input - Preset name, or a partial coordinate set merged over `defaults`.
 * @returns A plan ready to spread into `new Envelope({...})`.
 * @throws RangeError for an unknown preset or an invalid patch.
 */
function resolve(input: SpectrumPresetName | Partial<SpectrumParams> = {}): SpectrumPlan {
	const params = resolvePresetOrPatch<SpectrumParams, SpectrumPresetName>(
		SPECTRUM_SCHEMA,
		SPECTRUM_PRESETS,
		input
	);
	const { bayWidth, stagger } = params;
	return Object.freeze({
		facade: undefined,
		floorHeight: bayWidth,
		params: Object.freeze({ ...params, staggerShift: 0.5 * stagger * bayWidth }),
		rules: RULES
	});
}

/** Number of sphere rings whose meridian pitch matches the bay width, both in meters. */
function sphereRings(radius: number, bayWidth: number): number {
	const [fewest, most] = SPHERE_RINGS;
	return Math.min(most, Math.max(fewest, Math.round((Math.PI * radius) / bayWidth)));
}
