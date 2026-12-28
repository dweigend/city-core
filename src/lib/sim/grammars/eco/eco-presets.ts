/** All 60 eco presets: one primary design named after each system and two catalog studies. */

import { freezePresets } from '../facade/facade-schema.ts';
import { BAMBOO_TUBES_PRESETS } from './presets/bamboo-tubes-presets.ts';
import { EARTH_PRESETS } from './presets/earth-presets.ts';
import { EXOSKELETON_PRESETS } from './presets/exoskeleton-presets.ts';
import { KINETIC_PRESETS } from './presets/kinetic-presets.ts';
import { SOLAR_PRESETS } from './presets/solar-presets.ts';
import { TERRACE_PRESETS } from './presets/terrace-presets.ts';
import { TIMBER_PRESETS } from './presets/timber-presets.ts';

/** Frozen preset table in family order. */
export const ECO_PRESETS = freezePresets({
	...TIMBER_PRESETS,
	...BAMBOO_TUBES_PRESETS,
	...EARTH_PRESETS,
	...TERRACE_PRESETS,
	...SOLAR_PRESETS,
	...KINETIC_PRESETS,
	...EXOSKELETON_PRESETS
});

export type EcoPresetName = keyof typeof ECO_PRESETS;
