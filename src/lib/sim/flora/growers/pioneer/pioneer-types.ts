/** Packed wall pioneers and the plant records behind them. */

import type { Vec3 } from '../../../ports.ts';
import type { WallSurface } from '../../contracts/surfaces.ts';

/** Floats per lichen, moss and tuft, four `vec4` rows each. */
export const PIONEER_STRIDE = 16;
/** Floats per spring in `PioneerPlan.tuftBodies`, five `vec4` rows. */
export const TUFT_BODY_STRIDE = 20;

/**
 * Lichens, mosses and joint tufts of all walls. The last row of each record holds moisture, light
 * (tufts: 1 for a fern, 0 for grass), birth and phase. Births run on `LayerGrowth.pioneers`.
 */
export interface PioneerPlan {
	readonly lichenCount: number;
	/** Rows: position and radius, wall `u` and lobe count, wall normal and vigor, then the last row. */
	readonly lichens: Float32Array;
	readonly mossCount: number;
	/** Rows: position and height, wall `u` and radius u, wall normal and radius v, then the last row. */
	readonly mosses: Float32Array;
	readonly tuftCount: number;
	/** Rows: root and length, direction and spread, bend axis A and droop, then the last row. */
	readonly tufts: Float32Array;
	/**
	 * Springs in tuft order. Rows: root and phase, bend axis A and frequency, bend axis B and damping
	 * ratio, wall normal and compliance, then largest bend, least bend along B, 0, 0.
	 */
	readonly tuftBodies: Float32Array;
}

/** Point on the masonry with its microclimate. */
export interface PioneerSpot {
	readonly u: number;
	readonly v: number;
	/** Moisture in [0, 1]. */
	readonly moisture: number;
	/** Light in [0, 1] that the plant endures. */
	readonly light: number;
}

/** Successful settler of a cohort from which one or more plants grow. */
export interface PioneerFounder extends PioneerSpot {
	readonly vigor: number;
	readonly birth: number;
	/** Seed of everything that grows from this founder. */
	readonly seed: number;
}

/** Properties of every placed pioneer. */
export interface PioneerSite extends PioneerSpot {
	readonly wall: WallSurface;
	readonly vigor: number;
	readonly birth: number;
	readonly phase: number;
}

/** Flat rosette that never overlaps another one. */
export interface LichenSite extends PioneerSite {
	readonly radius: number;
	readonly lobes: number;
}

/** Moss carpet along a joint or round cushion on open masonry. */
export interface MossSite extends PioneerSite {
	readonly radiusU: number;
	readonly radiusV: number;
	readonly height: number;
}

/** Grass or fern rooted in a crack. */
export interface TuftSite extends PioneerSite {
	readonly isFern: boolean;
	/** Distance of the blade tips from the axis and their sag, as shares of the length. */
	readonly spread: number;
	readonly droop: number;
	readonly spring: TuftSpring;
}

/** Damped cantilever of one tuft. Direction and both axes form an orthonormal frame. */
export interface TuftSpring {
	readonly root: Vec3;
	readonly length: number;
	readonly direction: Vec3;
	/** Axis parallel to the wall. */
	readonly axisA: Vec3;
	/** Axis that points out of the wall. */
	readonly axisB: Vec3;
	/** Natural frequency in rad/s. */
	readonly frequency: number;
	readonly damping: number;
	/** Acceleration in m/s² per unit of wind. */
	readonly compliance: number;
	readonly maxBend: number;
	/** Least bend along `axisB` that keeps all blades in front of the wall; at most 0. */
	readonly minBendB: number;
}
