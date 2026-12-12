/** Adapts the shared organic blocks to the quad district's spacing and addresses. */

import { blockBoundary, type Pattern } from './border-chain.ts';
import type { QuadValues } from './grid-options.ts';
import { organicBlocks } from './organic-blocks.ts';
import { mix } from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';

/** Pins every negotiated midpoint during smoothing. */
export function quadPattern(values: QuadValues, seed: number, pool: PointPool): Pattern {
	return {
		spacing: values.cellSize,
		fill(loops, chains) {
			const { boundary, expand } = blockBoundary(loops, chains, (_, { coarse, final }) => {
				if (final.length === 2 * coarse.length - 1) return final;
				const samples = [coarse[0]];
				for (let i = 1; i < coarse.length; i++)
					samples.push(pool.weld(mix(coarse[i - 1], coarse[i], 0.5)), coarse[i]);
				return samples;
			});
			return organicBlocks(loops, boundary, values, seed, pool).map(({ key, ring }) => ({
				key: `quad/${key}`,
				ring: expand(ring)
			}));
		}
	};
}
