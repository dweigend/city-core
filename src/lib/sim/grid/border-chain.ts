/** Negotiates a single ordered subdivision for the two owners of each district border. */

import type { Cell } from './cell-frame.ts';
import type { Border, DistrictLoops } from './district-regions.ts';
import {
	distance,
	type Edge,
	edgeKey,
	edges,
	mix,
	type Point,
	parameter,
	type Ring
} from './planar-geometry.ts';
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

// Leave room for a pinned midpoint and for the smaller faces formed by subdivision.
const MIN_BLOCK_WELDS = 16;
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
		const stops = splitIntervals(edge, crossings, spacing, pool);
		const { coarse, final } = Number.isFinite(spacing)
			? flexibleStops(edge, stops, pool)
			: { coarse: stops, final: stops };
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

/** Pins the selected block vertices and restores intervening seam stops after smoothing. */
export function blockBoundary(
	loops: DistrictLoops,
	chains: Chains,
	sample: (edge: Edge, stops: Stops) => Ring
): {
	readonly boundary: Chains;
	expand(ring: Ring): Point[];
} {
	const boundary = new Map<string, Stops>();
	const extra = new Map<string, Ring>();
	loops.flat().forEach((edge) => {
		const chain = getChain(chains, edge);
		const final = sample(edge, chain);
		const coarse = final.filter((_, i) => i % 2 === 0);
		boundary.set(edgeKey(edge), { coarse, final });
		let start = 0;
		for (const point of final.slice(1)) {
			const end = chain.final.indexOf(point, start + 1);
			if (end < 0) throw new RangeError('Grid block vertices must follow the negotiated chain');
			if (end > start + 1)
				extra.set(edgeKey([chain.final[start], point]), chain.final.slice(start, end));
			start = end;
		}
	});
	return {
		boundary,
		expand: (ring: Ring) => edges(ring).flatMap((side) => extra.get(edgeKey(side)) ?? [side[0]])
	};
}

function splitIntervals(
	edge: Edge,
	crossings: number[],
	spacing: number,
	pool: PointPool
): Point[] {
	const length = distance(...edge);
	const points = new Set([edge[0]]);
	let previous = 0;
	for (const stop of crossings.sort((first, second) => first - second).concat(1)) {
		if (stop <= previous || stop > 1) continue;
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
	return [...points].sort((first, second) => parameter(first, edge) - parameter(second, edge));
}

// Keep close lattice contacts on the final seam without forcing a tiny quad between them.
function flexibleStops(edge: Edge, stops: Ring, pool: PointPool): Stops {
	const minimum = MIN_BLOCK_WELDS * pool.epsilon;
	const coarse = [edge[0]];
	const final = new Set(stops);
	for (const point of stops) {
		const previous = coarse[coarse.length - 1];
		if (
			point !== edge[1] &&
			(distance(previous, point) < minimum || distance(point, edge[1]) < minimum)
		)
			continue;
		const middle = pool.weld(mix(previous, point, 0.5));
		if (middle === previous || middle === point)
			throw new RangeError('Grid border spacing must allow distinct midpoints');
		coarse.push(point);
		final.add(middle);
	}
	return {
		coarse,
		final: [...final].sort((first, second) => parameter(first, edge) - parameter(second, edge))
	};
}
