/** Allocation of bamboo tubes: which lots of a storey open forward and which span along the wall. */

import { type FrameWall, gradedAt } from '../core/eco-frame.ts';
import { rollOf, type StoreyBand } from '../core/eco-layout.ts';
import type { EcoTopology } from '../eco-params.ts';

/** Place of one tube in a storey, in meters along the wall. */
export interface TubeLot {
	/** Stable name within the tier, equal on every facet that shows the lot. */
	readonly key: string;
	readonly x: number;
	readonly width: number;
	readonly isOwned: boolean;
	/** Whether a barrel projects outward here; otherwise the storey tube spans the lot. */
	readonly isForward: boolean;
}

/** One storey with its tubes. */
export interface TubeStorey {
	readonly storey: StoreyBand;
	/** Height of all tube axes. */
	readonly y: number;
	/** Lots in ascending wall position. */
	readonly lots: readonly TubeLot[];
}

/** Widest lot that a single barrel still fills. */
const LOT_WIDTH = 4.4;
/** Two neighboring mouths and one spanning lot form a cluster that shifts every second storey. */
const CLUSTER = 3;

/** Plans the tubes of every facade storey of a wall. */
export function planTubes(frame: FrameWall, topology: EcoTopology): TubeStorey[] {
	const bays = [...frame.bays].sort((a, b) => a.x0 - b.x0);
	const count = Math.max(1, Math.round(bays[0].width / LOT_WIDTH));
	return frame.tier.facadeStoreys.map((storey) => {
		const y = (storey.y0 + storey.y1) / 2;
		const lots = bays.flatMap(({ key, index, x0, width, isOwned }) =>
			Array.from({ length: count }, (_, i): TubeLot => {
				const size = width / count;
				const lot = { key: `${key}/${i}`, x: x0 + (i + 0.5) * size, width: size, isOwned };
				const place = [index * count + i, storey.index] as const;
				return { ...lot, isForward: opensForward(frame, topology, lot, place) };
			})
		);
		return { storey, y, lots };
	});
}

/**
 * The rhythm of the topology proposes the mouths. A low activity closes some of them, a high one
 * opens further lots.
 */
function opensForward(
	frame: FrameWall,
	topology: EcoTopology,
	{ key, x }: Pick<TubeLot, 'key' | 'x'>,
	[column, row]: readonly [number, number]
): boolean {
	const { tier, context } = frame;
	const isProposed =
		topology === 'vertical'
			? (column + Math.floor(row / 2)) % CLUSTER !== 0
			: (column + row) % 2 === 0;
	const y = tier.facadeStoreys[0].y0 + (row - tier.facadeStoreys[0].index) * 3;
	const activity = gradedAt(frame, context.params.activity, [x, y]);
	const roll = rollOf(tier, 'tube', `${key}/${row}`);
	return isProposed ? roll < 0.55 + 1.2 * activity : roll < 0.6 * (activity - 0.65);
}
