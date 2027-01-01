/** Label, range and A8 cadence of every Flora input, for controls and validation. */

import { booleanParam, numberParam } from '../grammars/facade/facade-schema.ts';
import type { FacadeParameterDescriptor, ParameterMap } from '../grammars/index.ts';
import type { FloraInputs } from './flora-options.ts';

const UNIT = [0, 1] as const;
/** Farthest ground center from the origin in meters. */
const FARTHEST = 50_000;
/** Longest side of one ground in meters. Larger meadows use several nodes. */
const LONGEST = 64;

/**
 * Descriptors of all inputs. `layout` derives surfaces, water or succession again, `geometry`
 * regrows single plant or hardware layers on the same surfaces, and `uniform` keeps the plan.
 */
export const floraParameters: ParameterMap<FloraInputs> = Object.freeze({
	rainfall: numberParam('Rainfall', UNIT, 'layout'),
	irrigation: numberParam('Irrigation', UNIT, 'layout'),
	windDir: numberParam('Wind direction (°)', [0, 360], 'layout', 1),
	groundX: numberParam('Ground center X (m)', [-FARTHEST, FARTHEST], 'layout', 0.5),
	groundZ: numberParam('Ground center Z (m)', [-FARTHEST, FARTHEST], 'layout', 0.5),
	groundWidth: numberParam('Ground width (m)', [0, LONGEST], 'layout', 0.5),
	groundDepth: numberParam('Ground depth (m)', [0, LONGEST], 'layout', 0.5),
	pioneers: numberParam('Pioneers', UNIT, 'geometry'),
	blossoms: numberParam('Blossoms', UNIT, 'geometry'),
	hanging: numberParam('Hanging strands', UNIT, 'geometry'),
	climbing: numberParam('Climbers', UNIT, 'geometry'),
	decks: numberParam('Roof and ground planting', UNIT, 'geometry'),
	trees: numberParam('Trees', UNIT, 'geometry'),
	ecoHardware: booleanParam('Eco-hardware', 'geometry'),
	dayOfYear: numberParam('Day of the year', [0, 365], 'uniform', 1),
	years: numberParam('Succession year', [0, 30], 'uniform', 0.1)
} satisfies Record<keyof FloraInputs, FacadeParameterDescriptor>);
