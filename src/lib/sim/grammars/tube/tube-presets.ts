/** Six authored tube designs; each one is a point in the continuous parameter space. */

import { freezePresets } from '../facade/facade-schema.ts';
import { TUBE_DEFAULTS, type TubeParams } from './tube-params.ts';

/** Frozen preset table. */
export const TUBE_PRESETS = freezePresets({
	pompidou: { ...TUBE_DEFAULTS },
	'fluted-ducts': {
		...TUBE_DEFAULTS,
		frame: 0,
		ducts: 0.95,
		skin: 0.45,
		transit: 0,
		cantilever: 0.3,
		palette: 'crimson'
	},
	'service-tower': {
		...TUBE_DEFAULTS,
		frame: 0,
		ducts: 0.68,
		skin: 0,
		transit: 0.3,
		cantilever: 0.35,
		bay: 4.4,
		palette: 'monochrome',
		finish: 0.85
	},
	'braced-tower': {
		...TUBE_DEFAULTS,
		frame: 1,
		ducts: 0.3,
		skin: 0,
		transit: 0,
		cantilever: 0.3,
		bay: 4.8
	},
	'corrugated-ducts': {
		...TUBE_DEFAULTS,
		frame: 0,
		ducts: 0.82,
		skin: 0.8,
		transit: 0.62,
		bay: 4.2,
		palette: 'industrial-navy'
	},
	'space-frame': {
		...TUBE_DEFAULTS,
		frame: 0.7,
		ducts: 0.15,
		skin: 0.42,
		transit: 0.62,
		cantilever: 0.9,
		bay: 4.6,
		palette: 'yellow-steel',
		glow: 0.55
	}
} satisfies Record<string, TubeParams>);

export type TubePresetName = keyof typeof TUBE_PRESETS;
