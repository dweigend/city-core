/** Builds weighted 3D cells, Lloyd steps and optional world-datum slices for one district. */

import { locateCell } from '../grid/cell-lookup.ts';
import type { GridMesh } from '../grid/grid-mesh.ts';
import type { DistrictDomain } from './district-domain.ts';
import { type FloorSlice, floorIndex, sliceFloors } from './floor-slices.ts';
import { sampleGround } from './ground-height.ts';
import {
	type ConvexCell,
	cellMetrics,
	planeTolerance,
	type Vec3,
	verticalBounds
} from './polyhedron.ts';
import {
	absorbTinyFragments,
	type BlockPart,
	buildBoundaryBlocks,
	buildRegularBlocks,
	preparePowerParts
} from './power-blocks.ts';
import { buildSiteTree } from './power-neighbors.ts';
import { buildPowerSites, type PowerSite, tooManyCells } from './power-sites.ts';
import {
	CELL_ZONE_ABOVE,
	CELL_ZONE_BURIED,
	CELL_ZONE_CUT,
	type DraftCell
} from './space-complex.ts';
import { maxCellsPerZone, type SpaceInputs } from './space-options.ts';

/** Generates the power diagram of one occupied Grid district, with stable lattice addresses. */
export function buildPowerCells(
	mesh: GridMesh,
	district: number,
	domain: DistrictDomain,
	options: SpaceInputs,
	sampled: readonly PowerSite[]
): DraftCell[] {
	let sites = sampled;
	const parts = preparePowerParts(domain, sites, options.cellSize);
	let tree = buildSiteTree(sites);
	let blocks = buildRegularBlocks(sites, tree, domain, parts);
	for (let step = 0; step < options.relaxSteps; step++) {
		sites = sites.map((site, i) => relaxSite(site, blocks[i], domain));
		tree = buildSiteTree(sites);
		blocks = buildRegularBlocks(sites, tree, domain, parts);
	}
	const cells: DraftCell[] = [];
	const context = { mesh, district, options, key: domain.key };
	const localTrees = absorbTinyFragments(parts, sites, blocks, domain.key);
	for (const [i, fragments] of blocks.entries()) {
		const blockKey = `${domain.key}/${sites[i].key}`;
		fragments.forEach((fragment) => {
			appendPart(cells, fragment, blockKey, context);
		});
	}
	for (const { site, block } of buildBoundaryBlocks(parts, tree, domain.key, localTrees)) {
		appendPart(cells, block, `${domain.key}/${site.key}`, context, true);
	}
	return cells;
}

interface ZoneContext {
	readonly mesh: GridMesh;
	readonly district: number;
	readonly options: SpaceInputs;
	readonly key: string;
}

/** Enumerates and budgets sites before any zone starts clipping. */
export function samplePowerSites(
	domain: DistrictDomain,
	options: SpaceInputs,
	seed: number
): PowerSite[] {
	return buildPowerSites(limitPowerSites(domain, options), options, seed);
}

/** Bounds site enumeration by the expected number of slices per regular block. */
function limitPowerSites(domain: DistrictDomain, options: SpaceInputs): DistrictDomain {
	const [, low, , , high] = domain.bounds;
	const floors = options.sliceFloors
		? Math.ceil(high / options.floorHeight) - Math.floor(low / options.floorHeight)
		: 1;
	const estimatedSlices = Math.min(
		floors,
		Math.ceil((2 * options.cellSize) / options.floorHeight) + 1
	);
	const limit = maxCellsPerZone / estimatedSlices;
	let accepted = 0;
	return {
		...domain,
		contains(x, z) {
			if (!domain.contains(x, z)) return false;
			if (++accepted > limit) throw tooManyCells(domain.key);
			return true;
		}
	};
}

function relaxSite(
	site: PowerSite,
	parts: readonly BlockPart[],
	domain: DistrictDomain
): PowerSite {
	let x = 0;
	let y = 0;
	let z = 0;
	let total = 0;
	for (const { cell } of parts) {
		const { volume, centroid } = cellMetrics(cell);
		x += centroid[0] * volume;
		y += centroid[1] * volume;
		z += centroid[2] * volume;
		total += volume;
	}
	if (total <= 0) return site;
	const position: Vec3 = [x / total, y / total, z / total];
	return domain.contains(position[0], position[2]) ? { ...site, position } : site;
}

function appendPart(
	cells: DraftCell[],
	{ cell, part }: BlockPart,
	blockKey: string,
	context: ZoneContext,
	boundary = false
): void {
	const partKey =
		part === undefined || boundary ? blockKey : `${blockKey}.${encodeURIComponent(part)}`;
	const slices = createSlices(cell, partKey, context.options);
	slices.forEach(({ cell, floor, metrics, snapped }) => {
		const { centroid, volume } = metrics;
		const [x, , z] = centroid;
		if (volume <= 0) return;
		const column = locateCell(context.mesh, x, z);
		if (context.mesh.district[column] !== context.district) return;
		const ground = sampleGround(context.mesh, column, x, z);
		if (ground === undefined) return;
		const sliced = context.options.sliceFloors;
		cells.push({
			...cell,
			key: sliced ? `${partKey}@${floor}` : partKey,
			blockKey,
			snapped,
			sliced,
			part,
			floor,
			districtIndex: context.district,
			zone: terrainZone(cell, ground),
			center: centroid,
			volume
		});
		if (cells.length > maxCellsPerZone) throw tooManyCells(context.key);
	});
}

function createSlices(
	cell: ConvexCell,
	key: string,
	{ cellSize, floorHeight, sliceFloors: sliced }: SpaceInputs
): FloorSlice[] {
	if (sliced) return sliceFloors(cell, key, floorHeight, cellSize);
	const metrics = cellMetrics(cell);
	return [{ cell, metrics, floor: floorIndex(metrics.centroid[1], floorHeight) }];
}

function terrainZone(cell: ConvexCell, ground: number): number {
	const [low, high] = verticalBounds(cell);
	if (low >= ground - planeTolerance) return CELL_ZONE_ABOVE;
	return high <= ground + planeTolerance ? CELL_ZONE_BURIED : CELL_ZONE_CUT;
}
