/** Shared contracts and packing constants of the Spectrum geometry and its shader. */

import type { Scope } from '../../envelope/envelope-scope.ts';
import type { CellPose } from './spectrum-pose.ts';

/** Number of mineral colors addressed by cell metadata. */
export const MINERAL_COUNT = 5;
/** Quantization steps for the integer drift channel. */
export const DRIFT_PACK_SCALE = 1000;
/** Fractional lining range below the next drift step. */
export const LINING_PACK_SCALE = 0.999;

/** Affine metric depth limit in a scope's tangent plane. */
export type ClearancePlane = readonly [u: number, v: number, offset: number];

/** Independent limits for negative and positive relief. */
export interface Clearance {
	readonly inward: readonly ClearancePlane[];
	readonly outward: readonly ClearancePlane[];
}

/** Stable metric inputs and six keyed samples in [0, 1) per cell. */
export interface CellContext {
	readonly scope: Scope;
	readonly radius: number;
	readonly clearance: Clearance;
	readonly activation: number;
	readonly handedness: number;
	readonly drift: number;
	readonly accent: number;
	readonly mineral: number;
	readonly lining: number;
}

/** Caller-owned indexed output and reusable per-cell scratch storage. */
export interface SpectrumBuffers {
	readonly positions: Float32Array;
	readonly normals: Float32Array;
	readonly toneMeta: Float32Array;
	readonly cellMeta: Float32Array;
	readonly indices: Uint32Array;
	readonly contours: Float64Array;
	readonly tones: Float64Array;
	readonly pose: CellPose;
}

/** Samples per closed contour. */
export const SLOTS = 20;
/** Scalars of one contour ring, as XYZ per slot. */
export const CONTOUR = 3 * SLOTS;
/** Subdivisions for a curved sweep. */
export const CURVED_STATIONS = 5;
/** Inward sweep and lining depth limit in meters. */
export const MAX_INWARD_DEPTH = 1.35;
/** Center depth relative to the sweep reach at full tilt. */
export const LIP_DEPTH_SHARE = 0.57;
