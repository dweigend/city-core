/** Traverses a spatial tree with a conservative power-plane bound for every subtree. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { type ConvexCell, clipPolyhedron, planeTolerance, type Vec3 } from './polyhedron.ts';
import type { PowerSite } from './power-sites.ts';

/** Actual site bounds, rebuilt after each Lloyd step. */
export interface SiteTree {
	readonly min: Vec3;
	readonly max: Vec3;
	readonly maxWeight: number;
	readonly branch: readonly [SiteTree, SiteTree] | null;
	readonly sites: readonly PowerSite[];
}

const leafSize = 8;
const midpoint = 0.5;

/** Splits at the median of the axis with greatest site spread. */
export function buildSiteTree(sites: readonly PowerSite[]): SiteTree {
	const min = new Vector3(Infinity, Infinity, Infinity);
	const max = new Vector3(-Infinity, -Infinity, -Infinity);
	const point = new Vector3();
	let maxWeight = -Infinity;
	for (const site of sites) {
		point.fromArray(site.position);
		min.min(point);
		max.max(point);
		maxWeight = Math.max(maxWeight, site.weight);
	}
	const extent = max.clone().sub(min).toArray();
	const axis = extent.indexOf(Math.max(...extent));
	return {
		min: min.toArray(),
		max: max.toArray(),
		maxWeight,
		branch: sites.length <= leafSize ? null : splitSites(sites, axis),
		sites: sites.length <= leafSize ? sites : []
	};
}

/** Clips in near-first tree order until all remaining branches are provably out of reach. */
export function clipPowerNeighbors(
	cell: ConvexCell,
	site: PowerSite,
	tree: SiteTree,
	district: string
): ConvexCell | null {
	return visit(tree, { site, district, maxWeight: tree.maxWeight, cell, reach: reach(cell, site) })
		.cell;
}

/** Clips against a small list of fixed generators using the same affine bisectors. */
export function clipPowerSites(
	cell: ConvexCell,
	site: PowerSite,
	others: readonly PowerSite[],
	district: string
): ConvexCell | null {
	const maxWeight = others.reduce((max, other) => Math.max(max, other.weight), site.weight);
	return clipLeaf(others, { site, district, maxWeight, cell, reach: reach(cell, site) }).cell;
}

interface Search {
	readonly site: PowerSite;
	readonly district: string;
	readonly maxWeight: number;
	readonly cell: ConvexCell | null;
	readonly reach: number;
}

function splitSites(sites: readonly PowerSite[], axis: number): [SiteTree, SiteTree] {
	const sorted = sites
		.slice()
		.sort((first, second) => first.position[axis] - second.position[axis]);
	const middle = Math.floor(sorted.length * midpoint);
	return [buildSiteTree(sorted.slice(0, middle)), buildSiteTree(sorted.slice(middle))];
}

function visit(tree: SiteTree, search: Search): Search {
	if (!search.cell || beyondReach(search, gapToBox(tree, search.site.position))) return search;
	if (!tree.branch) return clipLeaf(tree.sites, search);
	const [first, second] = tree.branch;
	const point = search.site.position;
	if (gapToBox(first, point) <= gapToBox(second, point)) return visit(second, visit(first, search));
	return visit(first, visit(second, search));
}

function clipLeaf(sites: readonly PowerSite[], search: Search): Search {
	const { site } = search;
	const position = new Vector3(...site.position);
	const ordered = sites
		.filter((other) => other !== site)
		.map((other) => {
			const difference = new Vector3(...other.position).sub(position);
			return { other, difference, gap: difference.length() };
		})
		.sort((first, second) => first.gap - second.gap);
	return ordered.reduce(clipSite, search);
}

function clipSite(
	search: Search,
	{ other, difference, gap }: { other: PowerSite; difference: Vector3; gap: number }
): Search {
	const { site, district, cell } = search;
	if (!cell || beyondReach(search, gap)) return search;
	if (gap === 0) {
		const wins =
			site.weight > other.weight || (site.weight === other.weight && site.key < other.key);
		return wins ? search : { ...search, cell: null };
	}
	const normal = difference.divideScalar(gap);
	const offset =
		normal.dot(new Vector3(...site.position)) +
		((gap ** 2 + site.weight - other.weight) * midpoint) / gap;
	const keys = site.key < other.key ? [site.key, other.key] : [other.key, site.key];
	const clipped = clipPolyhedron(
		cell,
		normal.toArray(),
		offset,
		`power:${district}:${keys.join('|')}`
	);
	if (clipped === cell) return search;
	return { ...search, cell: clipped, reach: clipped ? reach(clipped, site) : 0 };
}

/** Minimizes the plane distance over all gaps beyond the subtree's near edge. */
function beyondReach({ site, maxWeight, reach }: Search, gap: number): boolean {
	const weight = site.weight - maxWeight;
	const nearest = weight > 0 ? Math.max(gap, Math.sqrt(weight)) : gap;
	return nearest > 0 && ((nearest ** 2 + weight) * midpoint) / nearest > reach + planeTolerance;
}

function gapToBox({ min, max }: SiteTree, [x, y, z]: Vec3): number {
	return Math.hypot(
		Math.max(min[0] - x, x - max[0], 0),
		Math.max(min[1] - y, y - max[1], 0),
		Math.max(min[2] - z, z - max[2], 0)
	);
}

function reach(cell: ConvexCell, { position: [x, y, z] }: PowerSite): number {
	return cell.vertices.reduce(
		(max, point) => Math.max(max, Math.hypot(point[0] - x, point[1] - y, point[2] - z)),
		0
	);
}
