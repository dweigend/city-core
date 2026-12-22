/** Nine reference facades of the Spectrum grammar; any pair interpolates via `lerp`. */

import { freezePresets } from '../facade/facade-schema.ts';
import { SPECTRUM_DEFAULTS, type SpectrumParams } from './spectrum-params.ts';

/** Coordinates in the column order of the facades below. */
type Row = readonly [
	...layout: [bayWidth: number, stagger: number],
	...sweep: [relief: number, taper: number, hollow: number, round: number],
	...pose: [turn: number, bend: number, gap: number, variation: number, chroma: number]
];

/** Complete coordinate sets. */
export const SPECTRUM_PRESETS = freezePresets({
	'monolith-pods': SPECTRUM_DEFAULTS,
	'carved-pastel': facade([3.4, 0.34, -0.91, 0.94, 0.22, 0, 0.78, 0, 0.045, 0.75, 0.9]),
	'angled-hoods': facade([3.05, 0.62, 0.73, 0.19, 0.85, 0, 0.35, 0, 0.22, 0.6, 0.76]),
	'spike-skin': facade([1.85, 0.12, 0.98, 1, 0, 0, 0.21, 0, 0.065, 0, 0.12]),
	'slit-coffers': facade([2.35, 0.62, -0.42, 0.34, 0.49, 0, 0.23, 0, 0.12, 0.42, 0.38]),
	'radial-tubes': facade([2.2, 0.16, 0.91, 0.07, 0.97, 0, 0.24, 0, 0.28, 0.36, 0.87]),
	'porthole-shell': facade([2.35, 0, -0.58, 0.56, 0.8, 1, 0, 0, 0.03, 0.16, 0.48]),
	'wedge-balconies': facade([2.35, 0, 0.78, 0.06, 0.78, 0, 0.94, 0, 0.08, 0.65, 0.42]),
	'bent-pods': facade([3.1, 0.35, 0.92, 0.14, 0.84, 0.68, 0, 0.78, 0.1, 0.12, 0.82])
});

/** Stable name of a Spectrum preset. */
export type SpectrumPresetName = keyof typeof SPECTRUM_PRESETS;

function facade(row: Row): SpectrumParams {
	const [bayWidth, stagger, relief, taper, hollow, round, turn, bend, gap, variation, chroma] = row;
	return { bayWidth, stagger, relief, taper, hollow, round, turn, bend, gap, variation, chroma };
}
