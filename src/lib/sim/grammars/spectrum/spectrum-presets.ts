/** Nine reference facades of the Spectrum grammar as complete coordinate sets. */

import { freezePresets } from '../facade/facade-schema.ts';
import { SPECTRUM_DEFAULTS, type SpectrumParams } from './spectrum-params.ts';

/** Authored positions in the continuous spectrum; any pair interpolates via `lerp`. */
export const SPECTRUM_PRESETS = freezePresets({
	'monolith-pods': SPECTRUM_DEFAULTS,
	'carved-pastel': {
		bayWidth: 3.4,
		stagger: 0.34,
		relief: -0.91,
		taper: 0.94,
		hollow: 0.22,
		round: 0,
		turn: 0.78,
		bend: 0,
		gap: 0.045,
		variation: 0.75,
		chroma: 0.9
	},
	'angled-hoods': {
		bayWidth: 3.05,
		stagger: 0.62,
		relief: 0.73,
		taper: 0.19,
		hollow: 0.85,
		round: 0,
		turn: 0.35,
		bend: 0,
		gap: 0.22,
		variation: 0.6,
		chroma: 0.76
	},
	'spike-skin': {
		bayWidth: 1.85,
		stagger: 0.12,
		relief: 0.98,
		taper: 1,
		hollow: 0,
		round: 0,
		turn: 0.21,
		bend: 0,
		gap: 0.065,
		variation: 0,
		chroma: 0.12
	},
	'slit-coffers': {
		bayWidth: 2.35,
		stagger: 0.62,
		relief: -0.42,
		taper: 0.34,
		hollow: 0.49,
		round: 0,
		turn: 0.23,
		bend: 0,
		gap: 0.12,
		variation: 0.42,
		chroma: 0.38
	},
	'radial-tubes': {
		bayWidth: 2.2,
		stagger: 0.16,
		relief: 0.91,
		taper: 0.07,
		hollow: 0.97,
		round: 0,
		turn: 0.24,
		bend: 0,
		gap: 0.28,
		variation: 0.36,
		chroma: 0.87
	},
	'porthole-shell': {
		bayWidth: 2.35,
		stagger: 0,
		relief: -0.58,
		taper: 0.56,
		hollow: 0.8,
		round: 1,
		turn: 0,
		bend: 0,
		gap: 0.03,
		variation: 0.16,
		chroma: 0.48
	},
	'wedge-balconies': {
		bayWidth: 2.35,
		stagger: 0,
		relief: 0.78,
		taper: 0.06,
		hollow: 0.78,
		round: 0,
		turn: 0.94,
		bend: 0,
		gap: 0.08,
		variation: 0.65,
		chroma: 0.42
	},
	'bent-pods': {
		bayWidth: 3.1,
		stagger: 0.35,
		relief: 0.92,
		taper: 0.14,
		hollow: 0.84,
		round: 0.68,
		turn: 0,
		bend: 0.78,
		gap: 0.1,
		variation: 0.12,
		chroma: 0.82
	}
} satisfies Record<string, Readonly<SpectrumParams>>);

/** Stable name of a Spectrum preset. */
export type SpectrumPresetName = keyof typeof SPECTRUM_PRESETS;
