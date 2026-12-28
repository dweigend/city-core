/** Shared opening and floor plans of the Monolith walls and corner room. */

import type { ChartRect as Rect } from '../../facade/convex-cell.ts';

/** One carved void and its nominal throat depth in meters. */
export interface Opening extends Rect {
	readonly depth: number;
}

/** Adjacent openings joined around the end of the first wall. */
export interface Corner {
	readonly index: number;
	readonly first: Opening;
	readonly second: Opening;
}

/** One wall's openings and stable bay lighting coordinates. */
export interface WallPlan {
	readonly body: readonly Opening[];
	readonly ground: readonly Opening[];
	readonly bays: number;
	readonly seed: number;
}

/** Shared course elevations and participating wall plans for all three LODs. */
export interface MonolithPlan {
	readonly height: number;
	readonly floor: number;
	readonly datum: number;
	readonly crown: number;
	readonly transfer: number;
	readonly shoulder: number;
	readonly walls: readonly WallPlan[];
	readonly corner?: Corner;
}

/** A run of whole floors between the base and crown, in wall-local meters. */
export interface Floors {
	readonly start: number;
	readonly count: number;
	readonly pitch: number;
}

/** Golden ratio shared by the wall subdivisions and the corner room. */
export const PHI = (1 + Math.sqrt(5)) / 2;
