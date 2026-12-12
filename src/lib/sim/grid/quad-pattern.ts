/** Adapts the shared organic blocks to the quad district's spacing and addresses. */

import type { Cell } from './cell-frame.ts';
import type { QuadValues } from './grid-options.ts';
import { organicBlocks } from './organic-blocks.ts';
import type { Shape } from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';

/** Pins block midpoints during smoothing. */
export function quadPattern(
	values: QuadValues,
	seed: number,
	pool: PointPool,
	shape: Shape
): Cell[] {
	return organicBlocks(shape, values, seed, pool, 'ceil').map(({ key, ring }) => ({
		key: `quad/${key}`,
		ring
	}));
}
