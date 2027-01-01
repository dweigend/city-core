/** Validates and saves where an `Envelope` stands. Its volume and scopes stay in the local frame (A9). */

import type { Vec3 } from '../ports.ts';
import { validateNumber } from '../value-validation.ts';

/** Authored pose of an `Envelope`. Ignored on the prototypes of an `EnvelopeSet`. */
export interface EnvelopePoseOptions {
	/** Translation of the local origin in meters (default `[0, 0, 0]`). */
	readonly position?: Vec3;
	/** Rotation about +Y through the local origin in radians (default `0`). */
	readonly rotationY?: number;
	/** `'terrain'` adds the Terrain height below `position` to its Y (default `'none'`). */
	readonly ground?: EnvelopeGround;
}

/** What the Y of `Envelope.position` is measured from. */
export type EnvelopeGround = 'none' | 'terrain';

/** Resolved pose. */
export type EnvelopePose = Required<EnvelopePoseOptions>;

/** Pose at the origin. */
export const defaults: EnvelopePose = Object.freeze({
	position: Object.freeze([0, 0, 0] as const),
	rotationY: 0,
	ground: 'none'
});

/**
 * Validates a pose. Absent fields keep `current`, and so does an equal position.
 *
 * @throws RangeError for a position that is no finite triple, a non-finite rotation or another ground.
 */
export function readPose(
	{ position, rotationY, ground }: EnvelopePoseOptions,
	current: EnvelopePose = defaults
): EnvelopePose {
	if (ground !== undefined && ground !== 'none' && ground !== 'terrain')
		throw new RangeError(`Envelope ground must be 'none' or 'terrain', got ${String(ground)}`);
	return {
		position: position === undefined ? current.position : readPosition(position, current.position),
		rotationY:
			rotationY === undefined
				? current.rotationY
				: validateNumber('Envelope rotationY', rotationY, FINITE),
		ground: ground ?? current.ground
	};
}

/** Returns the non-default fields only (A3). */
export function serializePose({ position, rotationY, ground }: EnvelopePose): EnvelopePoseOptions {
	return {
		...(position.some((value) => value !== 0) && { position }),
		...(rotationY !== 0 && { rotationY }),
		...(ground !== 'none' && { ground })
	};
}

function readPosition(value: unknown, current: Vec3): Vec3 {
	if (!Array.isArray(value) || value.length !== 3)
		throw new RangeError('Envelope position must be an array of three numbers');
	const [x, y, z] = Array.from(value, (item, i) =>
		validateNumber(`Envelope position[${i}]`, item, FINITE)
	);
	const isSame = x === current[0] && y === current[1] && z === current[2];
	return isSame ? current : Object.freeze([x, y, z] as const);
}

const FINITE = { type: 'number' } as const;
