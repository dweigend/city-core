/** Binds a planned element to its wall, its stable rolls and its role in the triangle budget. */

import { TubeBrush } from '../core/tube-brush.ts';
import type { TubeWall } from '../core/tube-types.ts';
import type { PartKind, TubePart } from './part-budget.ts';
import { rollOf } from './part-ranks.ts';
import type { TierPlan } from './tube-plan.ts';

/** Stable name and wall of a planned element. */
interface PartHost {
	readonly key: string;
	readonly wall: TubeWall;
}

/** Creates a part that `draw` emits with a brush for its wall. */
export function wallPart(
	{ tier, axes }: Pick<TierPlan, 'tier' | 'axes'>,
	kind: PartKind,
	{ key, wall }: PartHost,
	draw: (brush: TubeBrush) => void
): TubePart {
	return {
		kind,
		rank: rollOf(tier, 'shed', key),
		hasJoints: rollOf(tier, 'joints', key) < axes.joints,
		draw: (context) => draw(new TubeBrush({ ...context, walls: tier.walls }, wall))
	};
}
