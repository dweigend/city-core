/** Samples each flexible border once, alternating block corners with pinned split points. */

import type { BorderChain } from './border-chain.ts';
import type { District, DistrictLoops } from './district-regions.ts';
import type { GridValues } from './grid-options.ts';
import {
	distance,
	type Edge,
	edgeKey,
	midpoint,
	mix,
	type Point,
	type Ring,
	type Shape
} from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';

/** Coarse block width relative to a generated parcel’s target cell size. */
export const POLYGON_BLOCK_SPACING = 2.15;
/** Maximum coarse intervals along one block border. */
const MAX_BLOCKS = 20000;
/** Skip movable anchors closer than this fraction of local spacing. */
const MINIMUM_SPACING_SHARE = 0.25;
/** Split gaps above this multiple of the requested spacing. */
const MAXIMUM_SPACING_SHARE = 2;

/** Returns the same chain in opposite directions for neighboring flexible districts. */
export function blockBoundaries(
	chains: readonly BorderChain[],
	districts: readonly District[],
	loops: readonly DistrictLoops[],
	pool: PointPool
): Shape[] {
	const sizes = districts.map(({ values }) => blockSize(values));
	const samples = new Map<string, Ring>();
	for (const { edge, stops, left, right } of chains) {
		const size = Math.min(sizes[left] ?? Infinity, sizes[right] ?? Infinity);
		if (!Number.isFinite(size)) continue;
		const outer = left < 0 || right < 0;
		const quad =
			districts[left]?.values.pattern === 'quad' || districts[right]?.values.pattern === 'quad';
		const chain =
			stops.length > 2
				? anchoredStops(stops, size / 2, pool)
				: uniformStops(edge, size, outer && quad, pool);
		samples.set(edgeKey(edge), chain.slice(0, -1));
		samples.set(edgeKey([edge[1], edge[0]]), chain.slice(1).reverse());
	}
	function stopsFor(edge: Edge): Ring {
		const stops = samples.get(edgeKey(edge));
		if (!stops) throw new Error('Missing flexible border stops');
		return stops;
	}
	return loops.map((district, i) =>
		Number.isFinite(sizes[i]) ? district.map((loop) => loop.flatMap(stopsFor)) : []
	);
}

function blockSize(values: GridValues): number {
	if (values.pattern === 'quad') return values.cellSize;
	if (values.pattern === 'polygons' && !values.polygons)
		return values.cellSize * POLYGON_BLOCK_SPACING;
	return Infinity;
}

function uniformStops(edge: Edge, size: number, roundUp: boolean, pool: PointPool): Point[] {
	const ratio = distance(...edge) / size;
	const blocks = Math.max(1, roundUp ? Math.ceil(ratio) : Math.round(ratio));
	if (blocks > MAX_BLOCKS) throw new RangeError('Increase cellSize for this block border');
	return Array.from({ length: 2 * blocks + 1 }, (_, i) =>
		pool.weld(mix(...edge, i / (2 * blocks)))
	);
}

function anchoredStops(stops: Ring, spacing: number, pool: PointPool): Point[] {
	const end = stops[stops.length - 1];
	const minimum = spacing * MINIMUM_SPACING_SHARE;
	const result = [stops[0]];
	let widest = 0;
	for (const point of stops.slice(1)) {
		const start = result[result.length - 1];
		const gap = distance(start, point);
		if (point !== end && (gap < minimum || distance(point, end) < minimum)) continue;
		const count = gap > spacing * MAXIMUM_SPACING_SHARE ? Math.round(gap / spacing) : 1;
		if (result.length + count > 2 * MAX_BLOCKS + 1)
			throw new RangeError('Increase cellSize for this block border');
		appendInterval(result, start, point, count, pool);
		if (!widest || gap / count > distance(result[widest - 1], result[widest]))
			widest = result.length - 1;
	}
	// Each coarse edge needs exactly two intervals. Split the widest for odd counts.
	if (result.length % 2 === 0) {
		const middle = pool.weld(midpoint(result[widest - 1], result[widest]));
		result.splice(widest, 0, middle);
	}
	return result;
}

/** Preserve exact endpoints when splitting a wide gap into equal intervals. */
function appendInterval(
	stops: Point[],
	start: Point,
	end: Point,
	count: number,
	pool: PointPool
): void {
	for (let i = 1; i < count; i++) stops.push(pool.weld(mix(start, end, i / count)));
	stops.push(end);
}
