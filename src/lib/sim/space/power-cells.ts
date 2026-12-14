/** Builds weighted 3D cells, Lloyd steps and optional world-datum slices for one district. */

import { locateCell } from '../grid/cell-lookup.ts';
import type { GridMesh } from '../grid/grid-mesh.ts';
import {
	clipDistrictPart,
	type DistrictDomain,
	type DistrictPart,
	partPolyhedron
} from './district-domain.ts';
import { type FloorSlice, floorIndex, sliceFloors } from './floor-slices.ts';
import { sampleGround } from './ground-height.ts';
import {
	boxPolyhedron,
	type ConvexCell,
	cellMetrics,
	planeTolerance,
	type Vec3,
	verticalBounds
} from './polyhedron.ts';
import { buildSiteTree, clipPowerNeighbors } from './power-neighbors.ts';
import { buildPowerSites, type PowerSite, tooManyCells } from './power-sites.ts';
import {
	CELL_ZONE_ABOVE,
	CELL_ZONE_BURIED,
	CELL_ZONE_CUT,
	type DraftCell
} from './space-complex.ts';
import { maxCellsPerZone, type SpaceInputs } from './space-options.ts';

interface BlockPart {
	readonly cell: ConvexCell;
	readonly part?: string;
}

/** Generates the power diagram of one occupied Grid district, with stable lattice addresses. */
export function buildPowerCells(
	mesh: GridMesh,
	district: number,
	domain: DistrictDomain,
	options: SpaceInputs,
	seed: number
): DraftCell[] {
	let sites = buildPowerSites(limitPowerSites(domain, options), options, seed);
	let blocks = buildBlocks(sites, domain);
	for (let step = 0; step < options.relaxSteps; step++) {
		sites = sites.map((site, i) => relaxSite(site, blocks[i], domain));
		blocks = buildBlocks(sites, domain);
	}
	const cells: DraftCell[] = [];
	for (const [i, parts] of blocks.entries()) {
		appendParts(cells, parts, `${domain.key}/${sites[i].key}`, {
			mesh,
			district,
			options
		});
		if (cells.length > maxCellsPerZone) throw tooManyCells(domain.key);
	}
	return cells;
}

interface ZoneContext {
	readonly mesh: GridMesh;
	readonly district: number;
	readonly options: SpaceInputs;
}

/** Stops enumerating sites once their worst-case slices and fragments exceed the budget. */
function limitPowerSites(domain: DistrictDomain, options: SpaceInputs): DistrictDomain {
	const [, low, , , high] = domain.bounds;
	const floors = options.sliceFloors
		? Math.ceil(high / options.floorHeight) - Math.floor(low / options.floorHeight)
		: 1;
	const limit = maxCellsPerZone / (floors * domain.parts.length);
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

function buildBlocks(sites: readonly PowerSite[], domain: DistrictDomain): BlockPart[][] {
	const tree = buildSiteTree(sites);
	const first = domain.parts[0];
	const initial =
		first.key === undefined ? partPolyhedron(first) : boxPolyhedron(domain.bounds, 'bounds');
	if (!initial) return sites.map(() => []);
	return sites.map((site) => {
		const block = clipPowerNeighbors(initial, site, tree, domain.key);
		if (!block) return [];
		if (first.key === undefined) return [{ cell: block }];
		return partitionBlock(block, domain.parts);
	});
}

function partitionBlock(block: ConvexCell, parts: readonly DistrictPart[]): BlockPart[] {
	const minX = Math.min(...block.vertices.map(([x]) => x));
	const maxX = Math.max(...block.vertices.map(([x]) => x));
	const minZ = Math.min(...block.vertices.map(([, , z]) => z));
	const maxZ = Math.max(...block.vertices.map(([, , z]) => z));
	const result: BlockPart[] = [];
	for (const part of parts) {
		const [left, , near, right, , far] = part.bounds;
		if (maxX <= left || minX >= right || maxZ <= near || minZ >= far) continue;
		const cell = clipDistrictPart(block, part);
		if (cell) result.push({ cell, part: part.key });
	}
	return result;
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

function appendParts(
	cells: DraftCell[],
	parts: readonly BlockPart[],
	blockKey: string,
	context: ZoneContext
): void {
	for (const { cell, part } of parts) {
		const partKey = part === undefined ? blockKey : `${blockKey}.${encodeURIComponent(part)}`;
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
		});
	}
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
