/** Wind that moves all plants, as the live input of every flora simulation. */

import { validateNumber } from '../../value-validation.ts';

/** Authored wind. Omitted fields use `defaults`. */
export interface WindInput {
	/** Strength in [0, 1.5]; at 0 all plants settle back to rest. */
	readonly strength?: number;
	/** Direction the wind blows toward, in degrees from +X toward +Z, in [0, 360]. */
	readonly windDir?: number;
	/** Irregular flutter in [0, 1]. */
	readonly turbulence?: number;
}

/** Wind with a unit direction in the XZ plane. */
export interface WindField {
	readonly strength: number;
	readonly x: number;
	readonly z: number;
	readonly turbulence: number;
}

export const defaults = { strength: 0.55, windDir: 35, turbulence: 0.55 } as const;

/** Resolves authored wind. Reuse the result until the wind changes. */
export function windField(input: WindInput = {}): WindField {
	const { strength, windDir, turbulence } = { ...defaults, ...input };
	const angle =
		(validateNumber('windDir', windDir, { type: 'number', min: 0, max: 360 }) * Math.PI) / 180;
	return Object.freeze({
		strength: validateNumber('strength', strength, { type: 'number', min: 0, max: 1.5 }),
		x: Math.cos(angle),
		z: Math.sin(angle),
		turbulence: validateNumber('turbulence', turbulence, { type: 'number', min: 0, max: 1 })
	});
}
