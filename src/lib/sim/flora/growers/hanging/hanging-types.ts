/** Packed hanging strands and the drafts behind them. */

import type { Vec3 } from '../../../ports.ts';

/** Simulated particles per strand. */
export const HANGING_NODES = 10;
/** Floats per strand in `HangingPlan.meta`, four `vec4` rows. */
export const HANGING_META_STRIDE = 16;

/** Hanging strands of all ledges, ordered by branch depth so parents always come first. */
export interface HangingPlan {
	readonly strandCount: number;
	/**
	 * Rows per strand: anchor and length, wall normal and wall plane offset, branch direction and
	 * phase, then parent strand (-1 for roots), parent node, branch depth and lateral kick.
	 */
	readonly meta: Float32Array;
	/** End index of the strands of branch depth 0, 1 and 2. */
	readonly depthEnds: readonly [number, number, number];
	/** Irregularity in [0, 1] that the solver uses for curved rest poses. */
	readonly organic: number;
	/** Suppleness in [0, 1]: 0 is a sculptural arch, 1 a loose curtain. */
	readonly flexibility: number;
}

/** Continuous growth form of a hanging layer. */
export interface HangingHabit {
	/** Mean strand length in meters. */
	readonly length: number;
	readonly branching: number;
	readonly density: number;
	readonly organic: number;
}

/** One strand before packing. `parent` counts within the strands of the previous depth. */
export interface StrandDraft {
	readonly anchor: Vec3;
	readonly length: number;
	readonly normal: Vec3;
	readonly wallOffset: number;
	readonly direction: Vec3;
	readonly phase: number;
	readonly parent: number;
	readonly parentNode: number;
	readonly depth: 0 | 1 | 2;
	readonly kick: number;
}
