/** Cuts a wall field into the power cells (Laguerre cells) of weighted planar sites. */

import { Vector2 } from 'three/src/math/Vector2.js';
import type { ChartRect } from '../core/brutalist-frame.ts';
import { clipHalfPlane } from '../core/convex-cell.ts';

/** Site of one cell in wall meters. */
export interface PowerSite {
	readonly point: Vector2;
	/** Squared radius in square meters; may be negative. */
	readonly weight: number;
}

/** Sites sorted into square buckets, so that a cell only meets its neighbors. */
interface SiteIndex {
	readonly size: number;
	/** Rings of buckets that reach every site from any other one. */
	readonly rings: number;
	/** Site numbers in the buckets exactly `ring` steps away from a point. */
	readonly ringAround: (point: Vector2, ring: number) => number[];
}

/**
 * Returns one convex counterclockwise cell per site, in site order. A site dominated by its
 * neighbors has an empty cell.
 *
 * @param spacing - Typical distance between sites in meters; it only affects speed.
 */
export function powerCells(
	sites: readonly PowerSite[],
	{ left, right, low, high }: ChartRect,
	spacing: number
): Vector2[][] {
	const index = indexSites(sites, spacing);
	const heaviest = sites.reduce((most, { weight }) => Math.max(most, weight), -Infinity);
	const field = [
		new Vector2(left, low),
		new Vector2(right, low),
		new Vector2(right, high),
		new Vector2(left, high)
	];
	return sites.map((_, i) => powerCell(sites, i, field, index, heaviest));
}

/**
 * @source https://doi.org/10.1137/0216006 (Aurenhammer 1987, definition of power, chordale and cell)
 * Adapted from city-reference/geometry-power-cell.ts.
 */
// deviation: visits the sites in growing rings and stops once no farther one can cut the cell.
function powerCell(
	sites: readonly PowerSite[],
	index: number,
	field: readonly Vector2[],
	{ size, rings, ringAround }: SiteIndex,
	heaviest: number
): Vector2[] {
	const { point, weight } = sites[index];
	let cell = field.slice();
	for (let ring = 0; ring <= rings && cell.length > 0; ring++) {
		const radius = Math.max(...cell.map((corner) => corner.distanceTo(point)));
		// A site at distance d cuts only if (d² + weight - its weight) / 2d < radius.
		if ((ring - 1) * size > radius + Math.sqrt(radius ** 2 + heaviest - weight)) break;
		for (const other of ringAround(point, ring)) cell = cutChordale(cell, sites, index, other);
	}
	return cell;
}

/** Removes the part of a cell that has less power to another site. */
function cutChordale(
	cell: Vector2[],
	sites: readonly PowerSite[],
	index: number,
	other: number
): Vector2[] {
	if (other === index || cell.length === 0) return cell;
	const { point, weight } = sites[index];
	const toOther = sites[other].point.clone().sub(point);
	const squared = toOther.lengthSq();
	const advantage = weight - sites[other].weight;
	if (squared === 0) return advantage > 0 || (advantage === 0 && index < other) ? cell : [];
	const offset = toOther.dot(point) + (squared + advantage) / 2;
	return cell.every((corner) => toOther.dot(corner) <= offset)
		? cell
		: clipHalfPlane(cell, toOther, offset);
}

function indexSites(sites: readonly PowerSite[], size: number): SiteIndex {
	const places = sites.map(({ point }) => bucketOf(point, size));
	const buckets = new Map<string, number[]>();
	for (const [i, place] of places.entries()) {
		const key = place.join();
		const bucket = buckets.get(key);
		if (bucket) bucket.push(i);
		else buckets.set(key, [i]);
	}
	const extents = [0, 1].map((axis) => {
		const steps = places.map((place) => place[axis]);
		return Math.max(...steps) - Math.min(...steps);
	});
	const ringAround = (point: Vector2, ring: number) => {
		const [column, row] = bucketOf(point, size);
		return ringOffsets(ring).flatMap(
			([right, up]) => buckets.get(`${column + right},${row + up}`) ?? []
		);
	};
	return { size, rings: Math.max(...extents), ringAround };
}

function bucketOf({ x, y }: Vector2, size: number): [column: number, row: number] {
	return [Math.floor(x / size), Math.floor(y / size)];
}

/** Bucket steps on the border of a square of half side `ring`. */
function ringOffsets(ring: number): [right: number, up: number][] {
	if (ring === 0) return [[0, 0]];
	return Array.from({ length: 2 * ring }, (_, i) => i - ring).flatMap(
		(step): [number, number][] => [
			[step, -ring],
			[ring, step],
			[-step, ring],
			[-ring, -step]
		]
	);
}
