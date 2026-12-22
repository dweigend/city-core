/** All fourteen historic reference plates and their names. */

import { freezePresets } from '../facade/facade-schema.ts';
import { CLASSIC_PRESETS } from './historic-presets-classic.ts';
import { REVIVAL_PRESETS } from './historic-presets-revival.ts';

/** Complete coordinate sets; any pair interpolates via `lerp`. */
export const HISTORIC_PRESETS = freezePresets({ ...CLASSIC_PRESETS, ...REVIVAL_PRESETS });

/** Name of a built-in historic preset. */
export type HistoricPresetName = keyof typeof HISTORIC_PRESETS;
