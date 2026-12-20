/** Placement contract of `EnvelopeSet`: validation, prototype bounds and derived world spheres. */

import { Matrix4 } from 'three/src/math/Matrix4.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import type { EnvelopeVolume } from './envelope-volume.ts';

/** One instance of a prototype `Envelope`; the prototype is authored around the origin. */
export interface EnvelopePlacement {
	/** `name` of a prototype `Envelope` child of the set. */
	readonly prototype: string;
	/** World translation in meters. */
	readonly position: readonly [number, number, number];
	/** Rotation about +Y in radians (default `0`). */
	readonly rotationY?: number;
	/** Positive local scale per axis (default `[1, 1, 1]`). */
	readonly scale?: readonly [number, number, number];
	/** Per-house historic warmth in [0, 1]; unset keeps the prototype's resolved warmth. */
	readonly warmth?: number;
}

/** Axis-aligned local bounds of a prototype volume in meters. */
export interface VolumeBounds {
	readonly min: readonly [number, number, number];
	readonly max: readonly [number, number, number];
}

/** Meters added to every bounding sphere for relief beyond the volume (balconies, cornices). */
export const RELIEF_MARGIN = 2;

const PLACEMENT_KEYS = new Set(['prototype', 'position', 'rotationY', 'scale', 'warmth']);
const matrix = new Matrix4();
const offset = new Vector3();
const stretch = new Vector3();

/**
 * Validates and deep-freezes authored placements.
 *
 * @throws RangeError for a non-array, unknown keys, empty prototype names, non-finite values,
 * non-positive scales or a warmth outside [0, 1].
 */
export function validatePlacements(input: unknown): readonly EnvelopePlacement[] {
	if (!Array.isArray(input)) throw new RangeError('EnvelopeSet placements must be an array');
	return Object.freeze(input.map((entry, i) => validatePlacement(entry, `placements[${i}]`)));
}

/** Local bounds of all tiers of a normalized volume. */
export function volumeBounds(volume: EnvelopeVolume): VolumeBounds {
	const min: [number, number, number] = [Infinity, volume.bottomY, Infinity];
	const max: [number, number, number] = [-Infinity, volume.topY, -Infinity];
	for (const tier of volume.tiers) {
		for (const [x, z] of tier.ring) {
			min[0] = Math.min(min[0], x);
			min[2] = Math.min(min[2], z);
			max[0] = Math.max(max[0], x);
			max[2] = Math.max(max[2], z);
		}
	}
	return { min, max };
}

/**
 * Writes the column-major world matrix `T · Ry · S` of a placement.
 *
 * @param target - Destination array; 16 floats are written at `offset16`.
 */
export function writePlacementMatrix(
	placement: EnvelopePlacement,
	target: Float32Array,
	offset16: number
): void {
	const [sx, sy, sz] = placement.scale ?? [1, 1, 1];
	matrix.makeRotationY(placement.rotationY ?? 0).scale(stretch.set(sx, sy, sz));
	matrix.setPosition(...placement.position);
	target.set(matrix.elements, offset16);
}

/**
 * Writes the world bounding sphere `(cx, cy, cz, radius)` of a placed prototype.
 *
 * @param world - The placement's 16-float matrix at `offset16`.
 * @param bounds - Local prototype bounds, or `null` for a missing prototype (radius `0`).
 */
export function writePlacementSphere(
	world: Float32Array,
	offset16: number,
	bounds: VolumeBounds | null,
	target: Float32Array,
	offset4: number
): void {
	if (!bounds) {
		target.set([world[offset16 + 12], world[offset16 + 13], world[offset16 + 14], 0], offset4);
		return;
	}
	matrix.fromArray(world, offset16);
	const { min, max } = bounds;
	offset.set((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
	offset.applyMatrix4(matrix);
	stretch.setFromMatrixScale(matrix);
	const radius = Math.hypot(
		(stretch.x * (max[0] - min[0])) / 2,
		(stretch.y * (max[1] - min[1])) / 2,
		(stretch.z * (max[2] - min[2])) / 2
	);
	target.set([offset.x, offset.y, offset.z, radius + RELIEF_MARGIN], offset4);
}

function validatePlacement(entry: unknown, path: string): EnvelopePlacement {
	if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
		throw new RangeError(`${path} must be a plain object`);
	}
	const record = entry as Record<string, unknown>;
	for (const key of Object.keys(record)) {
		if (!PLACEMENT_KEYS.has(key)) throw new RangeError(`Unknown ${path} key '${key}'`);
	}
	const { prototype, rotationY, warmth } = record;
	if (typeof prototype !== 'string' || !prototype) {
		throw new RangeError(`${path}.prototype must be a non-empty string`);
	}
	const placement: EnvelopePlacement = {
		prototype,
		position: triple(record.position, `${path}.position`, false),
		...(rotationY !== undefined && { rotationY: finite(rotationY, `${path}.rotationY`) }),
		...(record.scale !== undefined && { scale: triple(record.scale, `${path}.scale`, true) }),
		...(warmth !== undefined && { warmth: unit(warmth, `${path}.warmth`) })
	};
	return Object.freeze(placement);
}

function triple(
	value: unknown,
	path: string,
	positive: boolean
): readonly [number, number, number] {
	if (!Array.isArray(value) || value.length !== 3) {
		throw new RangeError(`${path} must be an array of three numbers`);
	}
	const numbers = value.map((item) => finite(item, path));
	if (positive && numbers.some((item) => item <= 0)) {
		throw new RangeError(`${path} must be positive, got ${String(value)}`);
	}
	return Object.freeze(numbers) as readonly [number, number, number];
}

function finite(value: unknown, path: string): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) {
		throw new RangeError(`${path} must be a finite number, got ${String(value)}`);
	}
	return value;
}

function unit(value: unknown, path: string): number {
	const number = finite(value, path);
	if (number < 0 || number > 1) throw new RangeError(`${path} must be in [0, 1], got ${number}`);
	return number;
}
