/** Boxes that circulation elements fill, including their bridges, landings and hangers. */

import type { BoxSpec, TubeTier } from '../core/tube-types.ts';
import { BRIDGE_HALF, BRIDGE_HEIGHT } from '../kit/shaft-kit.ts';
import { LANDING, STAIR_DEPTH } from '../kit/stair-kit.ts';
import type { DrumTransit, EscalatorTransit, StairTransit, TransitPlan } from './transit-plan.ts';

type Placed<Transit> = Transit & Pick<TransitPlan, 'z' | 'levels'>;

/** Height of a drum above its last floor on a slope, in meters. */
const LOFT_CABIN = 2.6;

/** Space that an element claims in the frame of its wall. */
export function transitBoxes(plan: TransitPlan, tier: TubeTier): BoxSpec[] {
	if (plan.kind === 'drum') return drumBoxes(plan, tier);
	return plan.kind === 'stair' ? stairBoxes(plan) : escalatorBoxes(plan);
}

/** Heights of all bridges and of the top of a drum. */
export function shaftLevels({ height, loft }: TubeTier, levels: readonly number[]): number[] {
	const top = levels[levels.length - 1];
	if (loft) return [...levels, Math.min(height, top + LOFT_CABIN)];
	return height - top > 1.5 ? [...levels, height] : [...levels];
}

function drumBoxes({ x, z, radius, levels }: Placed<DrumTransit>, tier: TubeTier): BoxSpec[] {
	const shaft = shaftLevels(tier, levels);
	const height = tier.loft ? shaft[shaft.length - 1] : tier.height;
	const top = Math.max(height, levels[levels.length - 1]) + 0.5;
	return [
		{ x0: x - radius, x1: x + radius, y0: 0, y1: top, z0: z - radius, z1: z + radius },
		{ x0: x - BRIDGE_HALF, x1: x + BRIDGE_HALF, y0: 0, y1: height, z0: 0, z1: z - radius }
	];
}

function stairBoxes({ x0, x1, z, levels }: Placed<StairTransit>): BoxSpec[] {
	const top = levels[levels.length - 1];
	const landings = levels.slice(1).map((y, k) => {
		const x = k % 2 === 0 ? x1 - LANDING : x0;
		return { x0: x, x1: x + LANDING, y0: y - 0.15, y1: y + BRIDGE_HEIGHT, z0: 0, z1: z };
	});
	return [{ x0, x1, y0: 0, y1: top + 1.1, z0: z, z1: z + STAIR_DEPTH }, ...landings];
}

function escalatorBoxes(plan: Placed<EscalatorTransit>): BoxSpec[] {
	const { path, bridges, hangers, radius, z } = plan;
	const legs = path.slice(1).map(([x, y], i) => {
		const [ax, ay] = path[i];
		return {
			x0: Math.min(ax, x) - 0.1,
			x1: Math.max(ax, x) + 0.1,
			y0: Math.min(ay, y) - radius * 1.2,
			y1: Math.max(ay, y) + radius,
			z0: z - radius,
			z1: z + radius
		};
	});
	const ties = hangers.map(([x, y]) => {
		return { x0: x - 0.1, x1: x + 0.1, y0: y - radius - 0.1, y1: y - radius + 0.1, z0: 0, z1: z };
	});
	const decks = bridges.map((x, i) => {
		const y = i === 0 ? path[0][1] : path[path.length - 1][1];
		const span = { x0: x - BRIDGE_HALF, x1: x + BRIDGE_HALF, z0: 0, z1: z - radius * 0.7 };
		return { ...span, y0: y - radius * 1.2, y1: y + radius };
	});
	return [...legs, ...ties, ...decks];
}
