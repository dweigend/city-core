/** Converts local demand and street rank into oriented public frontages. */

import { hashSeed, rng } from '../seeded-random.ts';
import type { PathsInputs } from './path-options.ts';
import type { Street } from './street-graph.ts';

/** Distances from an oriented street axis to each parcel front. */
export interface StreetWidth {
	/** Left side in meters. */
	readonly left: number;
	/** Right side in meters, zero for a one-sided quay. */
	readonly right: number;
}

const quietThreshold = 0.12;
const maxFrontShare = 0.3;
const minimumLaneShare = 0.6;

/** Routing resistance, approach preference and width policy for every rank. */
export const rankProfile = {
	lane: { resistance: 1, priority: 3, width: lane },
	walk: { resistance: 0.72, priority: 6, width: lane },
	corridor: { resistance: 0.58, priority: 10, width: lane },
	quay: { resistance: 0.64, priority: 0, width: (inputs: PathsInputs) => inputs.quayWidth },
	bridge: { resistance: 1, priority: 0, width: (inputs: PathsInputs) => inputs.bridgeWidth }
};

/** Scoped and citywide sizing use the same seeded split at a given address. */
export function streetWidth(
	edge: Street,
	inputs: PathsInputs,
	seed: number,
	span: number,
	override?: number
): StreetWidth {
	if (!edge.open) return Object.freeze({ left: 0, right: 0 });
	const width = override ?? rankProfile[edge.rank].width(inputs, edge.flow, span);
	let share = edge.rank === 'bridge' ? 0.5 : 1;
	if (edge.twin >= 0) {
		const variation = rng(hashSeed(seed, 'edge', edge.key))() - 0.5;
		share = 0.5 + inputs.asymmetry * variation;
	}
	const left = share * width;
	return Object.freeze({ left, right: width - left });
}

function lane({ laneWidth, maxWidth }: PathsInputs, flow: number, span: number): number {
	const intensity = Math.max(0, flow - quietThreshold) / (1 - quietThreshold);
	const fit = Math.max(minimumLaneShare * laneWidth, maxFrontShare * span);
	return Math.min(fit, laneWidth + intensity * (maxWidth - laneWidth));
}
