/** Clips nearest-site cells by perpendicular bisectors, visiting nearby sites first. */

import {
	bounds,
	dot,
	edges,
	midpoint,
	mix,
	type Point,
	type Ring,
	subtract
} from './planar-geometry.ts';

interface Branch {
	readonly site: Point;
	readonly axis: number;
	readonly lower?: Branch;
	readonly upper?: Branch;
}

/** Keeps site order independent of the search tree's median splits. */
export function voronoiCells(sites: Ring, boundary: Ring): Ring[] {
	const tree = split([...sites]);
	const { min, max } = bounds(boundary);
	const box: Ring = [min, [max[0], min[1]], max, [min[0], max[1]]];
	return sites.map((site) => trim(box, site, tree));
}

function split(sites: Point[]): Branch | undefined {
	if (!sites.length) return;
	const { min, max } = bounds(sites);
	const axis = max[0] - min[0] >= max[1] - min[1] ? 0 : 1;
	sites.sort((first, second) => first[axis] - second[axis]);
	const middle = Math.floor(sites.length / 2);
	return {
		site: sites[middle],
		axis,
		lower: split(sites.slice(0, middle)),
		upper: split(sites.slice(middle + 1))
	};
}

function trim(ring: Ring, site: Point, branch?: Branch): Ring {
	if (!branch) return ring;
	const { site: other, axis, lower, upper } = branch;
	const offset = site[axis] - other[axis];
	const near = trim(ring, site, offset < 0 ? lower : upper);
	const clipped = site === other ? near : bisect(near, site, other);
	// A site farther than twice the current radius cannot win any point of the cell.
	const limit = (offset / 2) ** 2;
	const reachable = clipped.some((point) => {
		const delta = subtract(point, site);
		return dot(delta, delta) >= limit;
	});
	return reachable ? trim(clipped, site, offset < 0 ? upper : lower) : clipped;
}

function bisect(ring: Ring, site: Point, other: Point): Ring {
	const normal = subtract(other, site);
	const middle = midpoint(site, other);
	const signed = (point: Point) => dot(subtract(point, middle), normal);
	const result: Point[] = [];
	for (const [start, end] of edges(ring)) {
		const first = signed(start);
		const second = signed(end);
		if (first <= 0) result.push(start);
		if (first * second < 0) result.push(mix(start, end, first / (first - second)));
	}
	return result;
}
