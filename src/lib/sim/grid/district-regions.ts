/** Resolves nested district ownership in alphabetical preorder. */

import type { GridValues } from './grid-options.ts';
import { area, type Edge, edges, openRing, type Point, type Ring } from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';
import { membership, partition, trace } from './region-boundary.ts';

export interface District {
	/** Escaped path from the root, stable across insertion order for named districts. */
	readonly key: string;
	/** Parent district index or -1 at the root. */
	readonly parent: number;
	readonly values: GridValues;
}

export interface Border {
	readonly edge: Edge;
	/** District on the left, or -1 outside the root. */
	readonly left: number;
	/** District on the right, or -1 outside the root. */
	readonly right: number;
}

export type DistrictLoops = readonly (readonly Edge[])[];

/** Drops hidden borders after clipping each child to the area inherited from its parent. */
export function resolveBorders(districts: readonly District[], pool: PointPool): Border[] {
	const shapes = districts.map(({ values }) => weldRegion(values.region, pool));
	const boundaries = shapes.map(edges);
	const borders: Border[] = [];
	for (const { edge, sources } of partition(boundaries.flat(), pool)) {
		const sides = boundaries.map((source, i) =>
			membership([shapes[i]], source, edge, pool.epsilon, sources)
		);
		const left = findOwner(districts, sides, 0);
		const right = findOwner(districts, sides, 1);
		if (left !== right) borders.push({ edge, left, right });
	}
	return borders;
}

/** Gives adjacent districts opposite traversals of each shared border. */
export function traceDistricts(borders: readonly Border[], count: number): DistrictLoops[] {
	const directed = Array.from({ length: count }, (): Edge[] => []);
	for (const { edge, left, right } of borders) {
		if (left >= 0) directed[left].push(edge);
		if (right >= 0) directed[right].push([edge[1], edge[0]]);
	}
	return directed.map((source) => trace(source).map(edges));
}

function weldRegion(region: Ring, pool: PointPool): Point[] {
	const ring = openRing(region).map((point) => pool.weld(point));
	const signedArea = area(ring);
	if (new Set(ring).size !== ring.length || Math.abs(signedArea) <= pool.epsilon ** 2) {
		throw new RangeError('Grid region must retain distinct vertices and area at Float32 precision');
	}
	return signedArea > 0 ? ring : ring.reverse();
}

function findOwner(
	districts: readonly District[],
	sides: readonly (readonly boolean[])[],
	side: number
): number {
	if (!sides[0][side]) return -1;
	let owner = 0;
	for (let i = 1; i < districts.length; i++) {
		if (districts[i].parent === owner && sides[i][side]) owner = i;
	}
	return owner;
}
