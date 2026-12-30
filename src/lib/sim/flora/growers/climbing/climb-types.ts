/** Packed climbing vines and the growth records behind them. */

/** World-space control points per strand. */
export const CLIMB_NODES = 12;
/** Floats per strand in `ClimbPlan.meta`, three `vec4` rows. */
export const CLIMB_META_STRIDE = 12;

/** Climbing strands of all walls, packed for GPU upload. */
export interface ClimbPlan {
	readonly strandCount: number;
	/** `(x, y, z, relief)` per node; relief in [0, 1] scales the lift off the wall. */
	readonly nodes: Float32Array;
	/**
	 * Rows per strand: wall normal and length, wall `u` axis and phase, then birth clock, tip clock,
	 * branch depth and zero. Clocks run on `LayerGrowth.climbers`.
	 */
	readonly meta: Float32Array;
	/** `SpeciesTraits.index` per strand; branches inherit it from their root. */
	readonly species: Uint8Array;
	/** Strands per branch depth 0, 1 and 2. */
	readonly depthCounts: readonly [number, number, number];
}

/** Continuous growth form of a climbing layer. */
export interface ClimbHabit {
	/** Lateral sprawl in [0, 1]: 0 climbs straight up. */
	readonly spread: number;
	readonly branching: number;
	readonly density: number;
}

/** Sample point of a grown vine in local wall meters. */
export interface VinePoint {
	readonly u: number;
	readonly v: number;
	readonly relief: number;
}

/** One grown vine before resampling. */
export interface GrownVine {
	readonly points: readonly VinePoint[];
	readonly depth: number;
	/** Growth clock in [0, 1] at which the vine starts and at which its tip is complete. */
	readonly birth: number;
	readonly tip: number;
	readonly phase: number;
	/** Position of the root along the wall in meters; branches keep the one of their parent. */
	readonly rootU: number;
}
