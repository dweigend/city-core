/** Clips regular and fixed Grid seam generators into the district's convex prisms. */

import {
	clipDistrictPart,
	type DistrictDomain,
	type DistrictPart,
	partPolyhedron
} from './district-domain.ts';
import { minimumSliceVolume } from './floor-slices.ts';
import { boxPolyhedron, type ConvexCell } from './polyhedron.ts';
import { cellMetrics } from './polyhedron-metrics.ts';
import {
	buildSiteTree,
	clipPowerNeighbors,
	clipPowerSites,
	type SiteTree
} from './power-neighbors.ts';
import { boundarySites, type PowerSite } from './power-sites.ts';

/** One convex fragment owned by a generator. */
export interface BlockPart {
	/** Convex geometry of this fragment. */
	readonly cell: ConvexCell;
	/** Grid column owning a nonconvex district fragment. */
	readonly part?: string;
}

interface PowerPart {
	readonly prism: DistrictPart;
	readonly initial: ConvexCell | null;
	readonly boundary: readonly PowerSite[];
}

/** Prepares fixed boundary sites and their clipping windows once for all Lloyd steps. */
export function preparePowerParts(
	domain: DistrictDomain,
	sites: readonly PowerSite[],
	cellSize: number
): PowerPart[] {
	return domain.parts.map((prism) => ({
		prism,
		initial:
			prism.key === undefined || prism.planes.some(({ seam }) => seam)
				? partPolyhedron(prism)
				: null,
		boundary: boundarySites(prism, sites, cellSize)
	}));
}

/** Builds regular power blocks; only the local seam sites compete within each fragment. */
export function buildRegularBlocks(
	sites: readonly PowerSite[],
	tree: SiteTree,
	domain: DistrictDomain,
	parts: readonly PowerPart[]
): BlockPart[][] {
	const [first] = parts;
	const convex = first.prism.key === undefined;
	const initial = convex ? first.initial : boxPolyhedron(domain.bounds, 'bounds');
	return sites.map((site) => {
		if (!initial) return [];
		const block = clipPowerNeighbors(initial, site, tree, domain.key);
		if (!block) return [];
		if (!convex) return partitionBlock(block, site, domain.key, parts);
		const cell = clipPowerSites(block, site, first.boundary, domain.key);
		return cell ? [{ cell }] : [];
	});
}

/** Yields fixed seam cells once, after the last regular site relaxation. */
export function* buildBoundaryBlocks(
	parts: readonly PowerPart[],
	tree: SiteTree,
	district: string,
	localTrees: ReadonlyMap<string, SiteTree>
): Generator<{ site: PowerSite; block: BlockPart }> {
	for (const { boundary, initial, prism } of parts) {
		const neighbors = prism.key === undefined ? tree : (localTrees.get(prism.key) ?? tree);
		if (initial) yield* boundaryBlocks(boundary, initial, neighbors, district, prism.key);
	}
}

/** Reassigns tiny, whole partition fragments by removing their local generators and reclipping. */
export function absorbTinyFragments(
	parts: readonly PowerPart[],
	sites: readonly PowerSite[],
	blocks: BlockPart[][],
	district: string
): ReadonlyMap<string, SiteTree> {
	const localTrees = new Map<string, SiteTree>();
	const tiny = findTinyFragments(blocks);
	for (const part of parts) {
		const key = part.prism.key;
		const excluded = key === undefined ? undefined : tiny.get(key);
		if (!excluded || key === undefined) continue;
		const result = reclipPart(part, sites, excluded, district);
		if (!result) continue;
		localTrees.set(key, result.tree);
		blocks.forEach((fragments, i) => {
			blocks[i] = fragments.filter(({ part }) => part !== key).concat(result.blocks[i]);
		});
	}
	return localTrees;
}

function findTinyFragments(blocks: readonly BlockPart[][]): Map<string, Set<number>> {
	const tiny = new Map<string, Set<number>>();
	blocks.forEach((fragments, i) => {
		fragments.forEach(({ cell, part }) => {
			if (part === undefined || cellMetrics(cell).volume >= minimumSliceVolume) return;
			const excluded = tiny.get(part) ?? new Set<number>();
			excluded.add(i);
			tiny.set(part, excluded);
		});
	});
	return tiny;
}

function reclipPart(
	part: PowerPart,
	sites: readonly PowerSite[],
	excluded: Set<number>,
	district: string
): { blocks: BlockPart[][]; tree: SiteTree } | undefined {
	const initial = part.initial ?? partPolyhedron(part.prism);
	const key = part.prism.key;
	if (!initial || key === undefined) return undefined;
	while (excluded.size < sites.length) {
		const tree = buildSiteTree(sites.filter((_, i) => !excluded.has(i)));
		const blocks = sites.map((site, i): BlockPart[] => {
			if (excluded.has(i)) return [];
			const regular = clipPowerNeighbors(initial, site, tree, district);
			const cell = regular && clipPowerSites(regular, site, part.boundary, district);
			return cell ? [{ cell, part: key }] : [];
		});
		const tiny = findTinyFragments(blocks).get(key);
		if (!tiny) return { blocks, tree };
		tiny.forEach((i) => {
			excluded.add(i);
		});
	}
	return undefined;
}

function* boundaryBlocks(
	sites: readonly PowerSite[],
	initial: ConvexCell,
	tree: SiteTree,
	district: string,
	part?: string
): Generator<{ site: PowerSite; block: BlockPart }> {
	for (const site of sites) {
		const bay = clipPowerSites(initial, site, sites, district);
		const cell = bay && clipPowerNeighbors(bay, site, tree, district);
		if (cell) yield { site, block: { cell, part } };
	}
}

function partitionBlock(
	block: ConvexCell,
	site: PowerSite,
	district: string,
	parts: readonly PowerPart[]
): BlockPart[] {
	const minX = Math.min(...block.vertices.map(([x]) => x));
	const maxX = Math.max(...block.vertices.map(([x]) => x));
	const minZ = Math.min(...block.vertices.map(([, , z]) => z));
	const maxZ = Math.max(...block.vertices.map(([, , z]) => z));
	const result: BlockPart[] = [];
	for (const { prism, boundary } of parts) {
		const [left, , near, right, , far] = prism.bounds;
		if (maxX <= left || minX >= right || maxZ <= near || minZ >= far) continue;
		const fragment = clipDistrictPart(block, prism);
		const cell = fragment && clipPowerSites(fragment, site, boundary, district);
		if (cell) result.push({ cell, part: prism.key });
	}
	return result;
}
