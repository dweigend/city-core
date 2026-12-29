/** Demand of all clusters for air, safety, power and water, and the part of it that runs outside. */

import type { TubeTier } from '../core/tube-types.ts';
import { ramp, rankOf } from './part-ranks.ts';
import type { Cluster, ClusterUse } from './space-program.ts';
import type { TubeAxes } from './tube-axes.ts';
import type { WallChart } from './wall-charts.ts';

/** Media in the order in which they choose their lanes; safety is smoke extraction. */
export const MEDIA = Object.freeze(['air', 'safety', 'power', 'water'] as const);
export type Medium = (typeof MEDIA)[number];

/** Flow that one cluster feeds into the network in front of its facade. */
export interface Demand {
	readonly cluster: Cluster;
	readonly medium: Medium;
	/** Flow in equivalent square meters of served floor. */
	readonly amount: number;
}

/** Flow per square meter of floor, relative to the air supply of an office. */
const INTENSITY: Readonly<Record<ClusterUse, Readonly<Record<Medium, number>>>> = {
	office: { air: 1, safety: 0.45, power: 0.35, water: 0.3 },
	atrium: { air: 1.2, safety: 0.9, power: 0.2, water: 0.2 },
	workshop: { air: 1.3, safety: 0.6, power: 0.6, water: 0.5 },
	mechanical: { air: 1.8, safety: 0.5, power: 0.8, water: 0.7 }
};
/** Smallest cluster that needs an own connection in square meters. */
const MIN_AREA = 12;
/** Exposure that is left on a facade behind stairs or escalators. */
const BEHIND_TRANSIT = 0.4;

/** Whether a medium leaves over the roof instead of through the ground. */
export function isRising(medium: Medium): boolean {
	return medium === 'air' || medium === 'safety';
}

/**
 * Demands on one chart, largest cluster first. All media of a cluster follow each other, so that
 * their trunks take neighboring lanes; gathering folds small media into the interior.
 */
export function planDemand(
	tier: TubeTier,
	axes: TubeAxes,
	clusters: readonly Cluster[],
	chart: WallChart,
	isBehindTransit: boolean
): Demand[] {
	const shares = exposedShares(axes, isBehindTransit);
	return clusters
		.filter((cluster) => cluster.chart === chart && cluster.area > MIN_AREA)
		.toSorted((a, b) => flowOf(b, 'air') - flowOf(a, 'air'))
		.flatMap((cluster) =>
			MEDIA.flatMap((medium): Demand[] => {
				const series = { kind: `demand-${medium}`, key: cluster.key, index: cluster.index };
				if (rankOf(tier, series, axes.order) >= shares[medium]) return [];
				return [{ cluster, medium, amount: flowOf(cluster, medium) }];
			})
		);
}

/** Share of the clusters whose supply runs outside, per medium. */
function exposedShares({ expose, gather }: TubeAxes, isBehind: boolean): Record<Medium, number> {
	const share = expose * (isBehind ? BEHIND_TRANSIT : 1);
	const small = 1 - ramp(gather, 0.2, 0.55);
	return {
		air: share,
		// Only a facade that shows nearly everything also shows its smoke extraction.
		safety: share * ramp(expose, 0.55, 0.85) * small,
		power: share * 0.75 * (1 - 0.6 * gather),
		water: share * 0.7 * small
	};
}

function flowOf({ area, use }: Cluster, medium: Medium): number {
	return area * INTENSITY[use][medium];
}
