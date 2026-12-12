/** Seeds and relaxes Voronoi sites inside the visible district before seam negotiation. */

import { rng } from '../seeded-random.ts';
import type { Pattern } from './border-chain.ts';
import { triangulate } from './constrained-triangulation.ts';
import type { DistrictLoops } from './district-regions.ts';
import type { VoronoiValues } from './grid-options.ts';
import {
	bounds,
	center,
	contains,
	type Point,
	type Ring,
	type Shape,
	turn
} from './planar-geometry.ts';
import { PointPool } from './point-pool.ts';
import { groupComponents } from './region-boundary.ts';
import { districtClipper, tilePattern } from './tile-clipping.ts';
import { voronoiCells } from './voronoi-cells.ts';

/** Uses the same final bisectors for border crossings and clipped cell rings. */
export function voronoiPattern(
	values: VoronoiValues,
	seed: number,
	loops: DistrictLoops,
	pool: PointPool
): Pattern {
	if (!loops.length) return tilePattern([], pool);
	const shape = loops.map((loop) => loop.map(([start]) => start));
	const boundary = shape.flat();
	const random = rng(seed, 'voronoi');
	let sites = groupComponents(shape).flatMap((component) =>
		seedSites(component, values, random, pool.epsilon)
	);
	for (let step = 0; step < values.relaxSteps; step++) {
		// Intermediate vertices must never attract final welds or neighboring districts.
		const temporary = new PointPool(boundary);
		const clip = districtClipper(shape, temporary);
		sites = voronoiCells(sites, boundary).map((ring, i) => {
			const pieces = clip(weldCell(ring, temporary));
			const target = centroid(pieces);
			return pieces.some((piece) => contains(piece, target)) ? target : sites[i];
		});
	}
	const tiles = voronoiCells(sites, boundary).map((ring, index) => ({
		key: `voronoi/${index}`,
		ring: weldCell(ring, pool)
	}));
	return tilePattern(tiles, pool, values.cellSize ** 2 * SLIVER_FRACTION);
}

const MAX_SITES = 20000;
const SLIVER_FRACTION = 0.05;

function seedSites(
	component: Shape,
	{ cellSize, organic }: VoronoiValues,
	random: () => number,
	epsilon: number
): Point[] {
	const [shell, ...holes] = component;
	const { min, max } = bounds(shell);
	const width = max[0] - min[0];
	const depth = max[1] - min[1];
	const columns = Math.max(1, Math.round(width / cellSize));
	const rows = Math.max(1, Math.round(depth / cellSize));
	if (columns * rows > MAX_SITES)
		throw new RangeError('Increase cellSize for this Voronoi district');
	const sites: Point[] = [];
	const offset = () => 0.5 + (random() - 0.5) * organic;
	for (let i = 0; i < columns * rows; i++) {
		const row = Math.floor(i / columns);
		const column = i % columns;
		const site: Point = [
			min[0] + ((column + offset()) * width) / columns,
			min[1] + ((row + offset()) * depth) / rows
		];
		if (contains(shell, site) && !holes.some((hole) => contains(hole, site))) sites.push(site);
	}
	if (sites.length) return sites;
	// Thin or deeply concave components can miss every sample.
	const { points, triangles } = triangulate(component, epsilon);
	return [center(triangles[0].map((vertex) => points[vertex]))];
}

function weldCell(ring: Ring, pool: PointPool): Ring {
	return [...new Set(ring.map((point) => pool.weld(point)))];
}

function centroid(pieces: Shape): Point {
	let x = 0;
	let z = 0;
	let weight = 0;
	for (const ring of pieces) {
		const [origin] = ring;
		for (let i = 2; i < ring.length; i++) {
			const previous = ring[i - 1];
			const point = ring[i];
			const signed = turn(origin, previous, point);
			x += signed * (origin[0] + previous[0] + point[0]);
			z += signed * (origin[1] + previous[1] + point[1]);
			weight += signed;
		}
	}
	return [x / (3 * weight), z / (3 * weight)];
}
