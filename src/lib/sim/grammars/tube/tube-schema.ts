/** Parameter descriptors, strict validation and interpolation of tube designs. */

import {
	choiceParam,
	coordinateFunctions,
	type GrammarSchema,
	numberParam
} from '../facade/facade-schema.ts';
import { TUBE_DEFAULTS, TUBE_PALETTES, type TubeParams } from './tube-params.ts';

/** Label, range and A8 cadence of every authored tube parameter. */
export const TUBE_SCHEMA = Object.freeze({
	name: 'tube',
	defaults: TUBE_DEFAULTS,
	parameters: Object.freeze({
		frame: numberParam('Frame', [0, 1], 'geometry'),
		ducts: numberParam('Ducts', [0, 1], 'geometry'),
		skin: numberParam('Skin', [0, 1], 'geometry'),
		transit: numberParam('Transit', [0, 1], 'geometry'),
		cantilever: numberParam('Cantilever', [0, 1], 'geometry'),
		bay: numberParam('Bay (m)', [2.8, 6], 'geometry', 0.1),
		palette: choiceParam('Palette', TUBE_PALETTES, 'uniform'),
		finish: numberParam('Finish', [0, 1], 'uniform'),
		glow: numberParam('Glow', [0, 1], 'uniform')
	})
}) satisfies GrammarSchema<TubeParams>;

const coordinates = coordinateFunctions<TubeParams>(TUBE_SCHEMA);

/** Throws `RangeError` for unknown keys or invalid values, and reads complete coordinates. */
export const { validate: validateTube, extract: extractTube } = coordinates;

/**
 * Interpolates two tube designs with `t` clamped to `[0, 1]`. Every slider moves continuously;
 * only the palette switches at the midpoint.
 *
 * @throws RangeError for an invalid design or a non-finite `t`.
 */
export function lerpTube(a: Readonly<TubeParams>, b: Readonly<TubeParams>, t: number): TubeParams {
	coordinates.validate(a);
	coordinates.validate(b);
	return coordinates.lerp(coordinates.extract(a), coordinates.extract(b), t);
}
