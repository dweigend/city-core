/** Packed tree branches and the growth records behind them. */

import type { CubicBezierCurve3 } from 'three/src/extras/curves/CubicBezierCurve3.js';

/** Floats per branch in `TreePlan.curves`, four `vec4` rows. */
export const BRANCH_CURVE_STRIDE = 16;
/** Floats per branch in `TreePlan.meta`, two `vec4` rows. */
export const BRANCH_META_STRIDE = 8;
/** Offset of the branch depth, length and phase in a `meta` record. */
export const BRANCH_META = { depth: 3, length: 5, phase: 6 } as const;

/** Branches of all trees. Every parent comes before its children. */
export interface TreePlan {
	readonly treeCount: number;
	readonly branchCount: number;
	/** Trunks, limbs and twigs. */
	readonly depthCounts: readonly [number, number, number];
	/**
	 * Cubic Bézier rows: start and base radius, first control and tip radius, second control and
	 * birth, end and tip clock. Clocks run on `LayerGrowth.trees`.
	 */
	readonly curves: Float32Array;
	/**
	 * Rows: twist-free reference axis and depth, then foliage pad radius, length, phase and leaf
	 * pads (0 none, 1 at the tip, 2 along the twig).
	 */
	readonly meta: Float32Array;
	/** Parent branch, or -1 for trunks. */
	readonly parents: Int32Array;
	/** Curve parameter on the parent where a branch starts. */
	readonly parentStations: Float32Array;
	/** `SpeciesTraits.index` per branch. */
	readonly species: Uint8Array;
}

/** Growth form that the tree amount controls. */
export interface TreeHabit {
	/** Height of a full-size tree in meters. */
	readonly height: number;
	readonly spread: number;
	readonly branching: number;
}

/** One grown branch in world meters. `parent` counts within its own tree. */
export interface TreeBranch {
	readonly curve: CubicBezierCurve3;
	readonly baseRadius: number;
	readonly tipRadius: number;
	readonly depth: 0 | 1 | 2;
	readonly parent: number;
	readonly parentStation: number;
	readonly birth: number;
	readonly tip: number;
	readonly padRadius: number;
	readonly phase: number;
}
