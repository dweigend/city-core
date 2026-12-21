/** Traverses a spatial tree with a conservative power-plane bound for every subtree. */

import { Vector3 } from 'three/src/math/Vector3.js';
import {
	type ConvexCell,
	clipPolyhedron,
	extendsBeyond,
	planeTolerance,
	type Vec3
} from './polyhedron.ts';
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
	tree: SiteTree
): ConvexCell | null {
	return visit(tree, { site, maxWeight: tree.maxWeight, cell, reach: reach(cell, site) }).cell;
}

interface Search {
	readonly site: PowerSite;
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

interface Neighbor {
	readonly other: PowerSite;
	/** Distance between the two sites in meters. */
	readonly gap: number;
}

function clipLeaf(sites: readonly PowerSite[], search: Search): Search {
	const { site } = search;
	return sites
		.filter((other) => other !== site)
		.map((other) => ({ other, gap: siteGap(site, other) }))
		.sort((first, second) => first.gap - second.gap)
		.reduce(clipSite, search);
}

function siteGap({ position: [x, y, z] }: PowerSite, { position }: PowerSite): number {
	return Math.sqrt((position[0] - x) ** 2 + (position[1] - y) ** 2 + (position[2] - z) ** 2);
}

function clipSite(search: Search, { other, gap }: Neighbor): Search {
	const { site, cell } = search;
	if (!cell || beyondReach(search, gap)) return search;
	if (gap === 0) {
		const wins =
			site.weight > other.weight || (site.weight === other.weight && site.key < other.key);
		return wins ? search : { ...search, cell: null };
	}
	const [x, y, z] = site.position;
	const scale = 1 / gap;
	const normalX = (other.position[0] - x) * scale;
	const normalY = (other.position[1] - y) * scale;
	const normalZ = (other.position[2] - z) * scale;
	const normal: Vec3 = [normalX, normalY, normalZ];
	const offset =
		normalX * x +
		normalY * y +
		normalZ * z +
		((gap ** 2 + site.weight - other.weight) * midpoint) / gap;
	// Most neighbors miss the shrunken cell, so the face tag is only built for a real cut.
	if (!extendsBeyond(cell, normal, offset)) return search;
	const clipped = clipPolyhedron(
		cell,
		normal,
		offset,
		other.void ? 'border:wall' : pairTag(site, other)
	);
	return { ...search, cell: clipped, reach: clipped ? reach(clipped, site) : 0 };
}

/** Names the face shared by two sites identically from both sides. */
function pairTag(site: PowerSite, other: PowerSite): string {
	const keys = site.key < other.key ? [site.key, other.key] : [other.key, site.key];
	return `power:${keys.map((key) => key.replaceAll('%', '%25').replaceAll('|', '%7C')).join('|')}`;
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
