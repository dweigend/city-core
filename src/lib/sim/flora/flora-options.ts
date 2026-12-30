/** Inputs of the Flora node with their defaults, ranges and update cadence (A3, A8). */

import type { CityNodeJSON, CityNodeOptions } from '../city-node.ts';
import type { ValueSchema } from '../value-validation.ts';

/** Inputs that shape the plan. A change replans the affected layers. */
export interface FloraStructure {
	/** Rainfall in [0, 1]; 1 is a wet Central European year. */
	readonly rainfall: number;
	/** Drip irrigation from the cisterns in [0, 1]. */
	readonly irrigation: number;
	/** Direction the wind blows toward, in degrees from +X toward +Z, in [0, 360]. */
	readonly windDir: number;
	/** Amount of lichens, mosses and joint tufts in [0, 1]. */
	readonly pioneers: number;
	/** Share of possible blossom clusters in [0, 1]. */
	readonly blossoms: number;
	/** Amount of hanging strands in [0, 1]. */
	readonly hanging: number;
	/** Amount of climbers in [0, 1]. */
	readonly climbing: number;
	/** Amount of roof planting in [0, 1]. */
	readonly decks: number;
	/** Size of the street trees in [0, 1]; 0 plants none. */
	readonly trees: number;
	/** Shows trellises, cisterns, panels, pergolas and street furniture. */
	readonly ecoHardware: boolean;
}

/** All resolved inputs of a Flora node. */
export interface FloraInputs extends FloraStructure {
	/** Live day of the year in [0, 365]. It never changes the plan. */
	readonly dayOfYear: number;
	/** Live succession year in [0, 30]. It never changes the plan. */
	readonly years: number;
}

/** Options of `new Flora()` and `flora.setValues()`. Omitted fields use `defaults`. */
export interface FloraOptions extends CityNodeOptions, Partial<FloraInputs> {}

/** Serialized Flora node with its non-default inputs. */
export interface FloraJSON extends CityNodeJSON, Partial<FloraInputs> {
	readonly kind: 'flora';
}

export const defaults: FloraInputs = Object.freeze({
	rainfall: 0.72,
	irrigation: 0.78,
	windDir: 35,
	pioneers: 0.72,
	blossoms: 0.85,
	hanging: 0.48,
	climbing: 0.48,
	decks: 0.62,
	trees: 0.75,
	ecoHardware: true,
	dayOfYear: 142,
	years: 22
});

const UNIT = { type: 'number', min: 0, max: 1 } as const;

/** Accepted options and their ranges. */
export const floraSchema: ValueSchema = {
	name: { type: 'string' },
	rainfall: UNIT,
	irrigation: UNIT,
	windDir: { type: 'number', min: 0, max: 360 },
	pioneers: UNIT,
	blossoms: UNIT,
	hanging: UNIT,
	climbing: UNIT,
	decks: UNIT,
	trees: UNIT,
	ecoHardware: { type: 'boolean' },
	dayOfYear: { type: 'number', min: 0, max: 365 },
	years: { type: 'number', min: 0, max: 30 }
};

/** Inputs that differ from `defaults`. */
export function authoredInputs(inputs: FloraInputs): Partial<FloraInputs> {
	const keys = Object.keys(defaults) as (keyof FloraInputs)[];
	return Object.fromEntries(
		keys.filter((key) => inputs[key] !== defaults[key]).map((key) => [key, inputs[key]])
	);
}
