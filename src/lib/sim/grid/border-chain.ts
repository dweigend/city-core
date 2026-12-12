/** Negotiates a single ordered subdivision for the two owners of each district border. */

import type { Cell } from './cell-frame.ts';
import type { Border, DistrictLoops } from './district-regions.ts';
import { distance, type Edge, edgeKey, mix, type Point, type Ring } from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';

export interface Pattern {
	/** Maximum coarse border spacing in meters for a flexible district. */
	readonly spacing?: number;
	/** Interior lattice crossings as fractions along the directed edge. */
	crossings?(edge: Edge): number[];
	/** Generates the district's cells after both sides agree on their stops. */
	fill(loops: DistrictLoops, chains: Chains): Cell[];
}

interface Stops {
	/** Shared lattice crossings and flexible spacing stops. */
	readonly coarse: Ring;
	/** Includes a midpoint per interval if either side is flexible. */
	readonly final: Ring;
}

export type Chains = ReadonlyMap<string, Stops>;

const MAX_SEGMENTS = 20000;

/** Stores both directions so adjacent districts share identical point objects. */
export function negotiateBorders(
	borders: readonly Border[],
	patterns: readonly Pattern[],
	pool: PointPool
): Chains {
	const chains = new Map<string, Stops>();
	for (const { edge, left, right } of borders) {
		const owners = [patterns[left], patterns[right]].filter(Boolean);
		const spacing = Math.min(...owners.map((owner) => owner.spacing ?? Infinity));
		const crossings = owners.flatMap((owner) => owner.crossings?.(edge) ?? []);
		const coarse = splitIntervals(edge, crossings, spacing, pool);
		const final = Number.isFinite(spacing) ? addMidpoints(coarse, pool) : coarse;
		chains.set(edgeKey(edge), { coarse, final });
		chains.set(edgeKey([edge[1], edge[0]]), {
			coarse: [...coarse].reverse(),
			final: [...final].reverse()
		});
	}
	return chains;
}

/** Looks up the stops for an oriented border. */
export function getChain(chains: Chains, edge: Edge): Stops {
	const stops = chains.get(edgeKey(edge));
	if (!stops) throw new RangeError('Grid border must have a negotiated chain');
	return stops;
}

/** Joins chains into open rings without repeating their shared endpoints. */
export function outline(loops: DistrictLoops, chains: Chains, phase: keyof Stops): Point[][] {
	return loops.map((loop) => loop.flatMap((edge) => getChain(chains, edge)[phase].slice(0, -1)));
}

function splitIntervals(
	edge: Edge,
	crossings: number[],
	spacing: number,
	pool: PointPool
): Point[] {
	const length = distance(...edge);
	const margin = pool.epsilon / length;
	const points = new Set([edge[0]]);
	let previous = 0;
	for (const stop of crossings.sort((first, second) => first - second).concat(1)) {
		if (stop < 1 && (stop >= 1 - margin || stop - previous <= margin)) continue;
		const interval = (stop - previous) * length;
		const count = Math.max(1, Math.ceil((interval - pool.epsilon) / spacing));
		if (count > MAX_SEGMENTS) throw new RangeError('Increase cellSize for this quad border');
		for (let i = 1; i <= count; i++) {
			const fraction = previous + ((stop - previous) * i) / count;
			const point = stop === 1 && i === count ? edge[1] : pool.weld(mix(...edge, fraction));
			points.add(point);
		}
		previous = stop;
	}
	return [...points];
}

function addMidpoints(coarse: Ring, pool: PointPool): Point[] {
	const points = [coarse[0]];
	for (let i = 1; i < coarse.length; i++) {
		const start = coarse[i - 1];
		const end = coarse[i];
		const middle = pool.weld(mix(start, end, 0.5));
		if (middle === start || middle === end)
			throw new RangeError('Grid border spacing must allow distinct midpoints');
		points.push(middle, end);
	}
	return points;
}
