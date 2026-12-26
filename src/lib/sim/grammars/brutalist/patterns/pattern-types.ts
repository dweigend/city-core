/** Contract between aperture patterns and the facade that seats their holes. */

import type { Vector2 } from 'three/src/math/Vector2.js';
import type { FacadeLod } from '../../facade/facade-types.ts';
import type { ChartRect } from '../brutalist-frame.ts';
import type { BrutalistParams } from '../brutalist-params.ts';

/** Clear field of one wall in wall meters: x along the wall, y up from the tier foundation. */
export interface PatternChart extends ChartRect {
	/** Full wall length in meters; the field ends at a solid margin before both corners. */
	readonly width: number;
	/** Whether x wraps around at `width`, as on a drum. */
	readonly periodic: boolean;
	/** Storey height in meters and the elevation of one storey line. */
	readonly floor: number;
	readonly datum: number;
	/** Stable seed of this wall (A6). */
	readonly seed: number;
	/** Detail for curve sampling only; the module stays the same, or the pattern would jump. */
	readonly lod: FacadeLod;
}

/** Authored coordinates that a pattern may read. */
export type PatternDesign = Omit<BrutalistParams, 'base'>;

/**
 * Apertures of one wall in chart meters: counterclockwise, simple, mutually disjoint and separated
 * by the ribs. Convex holes may leave the field, which clips them; every other hole must stay inside.
 */
export type WallPattern = (chart: PatternChart, design: PatternDesign) => Vector2[][];
