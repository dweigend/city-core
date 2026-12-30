/** Packed roof planting and the plant records behind it. */

import type { Vec3 } from '../../../ports.ts';
import type { ElasticBodies } from '../../contracts/elastic-bodies.ts';

/** Floats per tussock in `DeckPlan.tussocks`, two `vec4` rows. */
export const TUSSOCK_STRIDE = 8;
/** Floats per cushion in `DeckPlan.cushions`, two `vec4` rows. */
export const CUSHION_STRIDE = 8;
/** Floats per stem in `DeckPlan.stems`, four `vec4` rows. */
export const STEM_STRIDE = 16;
/** Offset of the branch depth in a stem record. */
export const STEM_DEPTH_OFFSET = 13;

/** Grasses, sedum and shrubs of all decks. Births run on `LayerGrowth.decks`. */
export interface DeckPlan {
	readonly tussockCount: number;
	/** Rows: root and height, then radius, yaw, tone and birth. */
	readonly tussocks: Float32Array;
	readonly cushionCount: number;
	/** Rows: root and height, then radius x, radius z, yaw and tone. */
	readonly cushions: Float32Array;
	readonly shrubCount: number;
	readonly stemCount: number;
	/**
	 * Quadratic Bézier stems. Rows: start and base radius, control point and tip radius, end and
	 * root height y, then trunk height, branch depth, birth and body.
	 */
	readonly stems: Float32Array;
	/** Springs of all tussocks, then of all cushions, then of all shrub trunks. */
	readonly bodies: ElasticBodies;
}

/** One ornamental grass. */
export interface Tussock {
	readonly root: Vec3;
	readonly height: number;
	readonly radius: number;
	readonly yaw: number;
	readonly tone: number;
	readonly phase: number;
	readonly birth: number;
}

/** One sedum mound. */
export interface Cushion {
	readonly root: Vec3;
	readonly height: number;
	readonly radiusX: number;
	readonly radiusZ: number;
	readonly yaw: number;
	readonly tone: number;
	readonly phase: number;
}

/** One woody curve of a shrub trunk, fork or shoot. */
export interface ShrubStem {
	readonly start: Vec3;
	readonly control: Vec3;
	readonly end: Vec3;
	readonly baseRadius: number;
	readonly tipRadius: number;
	readonly depth: 0 | 1 | 2;
	readonly birth: number;
}

/** One trunk of a shrub that bends as a whole with all its forks. */
export interface ShrubTrunk {
	readonly root: Vec3;
	readonly height: number;
	readonly phase: number;
	readonly stems: readonly ShrubStem[];
}
