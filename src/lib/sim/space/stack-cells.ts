/** Extrudes Grid cell rings between consecutive world-Y floor planes. */

import { type GridMesh, POSITION_STRIDE } from '../grid/grid-mesh.ts';
import { type Point, turn } from '../grid/planar-geometry.ts';
import { hashSeed } from '../seeded-random.ts';
import { floorIndexLimit, invalidFloor } from './floor-slices.ts';
import { type Vec3, verticalBounds } from './polyhedron.ts';
import type { LiveSite, PowerZone } from './power-sites.ts';
import {
	CELL_ZONE_ABOVE,
	CELL_ZONE_BURIED,
	CELL_ZONE_CUT,
	type DraftCell
} from './space-complex.ts';
import { maxCellsPerZone, type SpaceInputs } from './space-options.ts';

interface Column {
	readonly key: string;
	readonly districtIndex: number;
	readonly ring: readonly Vec3[];
	readonly walls: readonly string[];
}

interface FloorRange {
	readonly start: number;
	readonly end: number;
	readonly buried: number;
	readonly clear: number;
}

const floorEpsilon = 1e-7;
const polygonAreaDivisor = 2;
const polygonMomentDivisor = 3;
const midpoint = 0.5;

/** Emits prisms only in the selected districts, retaining the current Grid half-edges. */
export function buildStackCells(
	mesh: GridMesh,
	zones: ReadonlyMap<number, SpaceInputs>
): DraftCell[] {
	return mesh.cellKeys.flatMap((key, index) => {
		const districtIndex = mesh.district[index];
		const zone = zones.get(districtIndex);
		if (zone?.pattern !== 'stack') return [];
		const ring = readCellRing(mesh, index);
		const start = mesh.cellStart[index];
		const walls = Array.from({ length: ring.length }, (_, i) => wallTag(mesh, start + i));
		return extrudeColumn({ key, districtIndex, ring, walls }, zone);
	});
}

/** Emits Grid-centered 3D sites for a stack zone bordering a volumetric pattern. */
export function buildStackSites(mesh: GridMesh, zone: PowerZone): LiveSite[] {
	const { cellSize, floorHeight, height, depth, seed } = zone.options;
	const pitch = Math.max(floorHeight, Math.round(cellSize / floorHeight) * floorHeight);
	const districtSeed = hashSeed(seed, 'stack', zone.key);
	const sites: LiveSite[] = [];
	for (let index = 0; index < mesh.cellKeys.length; index++) {
		if (mesh.district[index] !== zone.district) continue;
		const ring = readCellRing(mesh, index);
		const { center } = footprint(ring);
		const [low, high] = verticalBounds({ vertices: ring });
		const ground = (low + high) * midpoint;
		appendStackColumn(sites, mesh.cellKeys[index], center, [low - depth, high + height], {
			pitch,
			ground,
			districtSeed,
			zone
		});
		if (sites.length > maxCellsPerZone)
			throw new RangeError(`District "${zone.key}" exceeds maxCellsPerZone (${maxCellsPerZone})`);
	}
	return sites;
}

function readCellRing(mesh: GridMesh, index: number): Vec3[] {
	const sides = mesh.cellVertex.subarray(mesh.cellStart[index], mesh.cellStart[index + 1]);
	return Array.from(sides, (vertex): Vec3 => {
		const offset = POSITION_STRIDE * vertex;
		return [mesh.position[offset], mesh.position[offset + 1], mesh.position[offset + 2]];
	});
}

function appendStackColumn(
	sites: LiveSite[],
	cellKey: string,
	[x, z]: Point,
	[bottom, top]: readonly [number, number],
	context: { pitch: number; ground: number; districtSeed: number; zone: PowerZone }
): void {
	const start = Math.floor(bottom / context.pitch);
	const end = Math.ceil(top / context.pitch);
	for (let layer = start; layer < end; layer++) {
		const y = (layer + midpoint) * context.pitch;
		if (y < bottom || y > top) continue;
		const key = `${cellKey}/${layer}`;
		sites.push({
			key,
			position: [x, y, z],
			weight: 0,
			priority: hashSeed(context.districtSeed, 'stack', key),
			ground: context.ground,
			zone: context.zone
		});
	}
}

function wallTag(mesh: GridMesh, side: number): string {
	const twin = mesh.twin[side];
	if (twin < 0) return `border:${side}`;
	return `wall:${Math.min(side, twin)}:${Math.max(side, twin)}`;
}

function extrudeColumn(column: Column, options: SpaceInputs): DraftCell[] {
	const { ring, key, districtIndex, walls } = column;
	const { start, end, buried, clear } = floorRange(ring, options);
	const { floorHeight } = options;
	if (start >= end) return [];
	const { center, area } = footprint(ring);
	const base = ring.map((_, i) => i);
	// A counterclockwise Grid ring in XZ points toward -Y in XYZ.
	const faces = [base, [...base].reverse().map((i) => i + ring.length), ...wallLoops(base)];
	return Array.from({ length: end - start }, (_, i): DraftCell => {
		const floor = start + i;
		return {
			key: `${key}@${floor}`,
			blockKey: key,
			vertices: [
				...atHeight(ring, floor * floorHeight),
				...atHeight(ring, (floor + 1) * floorHeight)
			],
			faces,
			tags: [
				`floor:${key}:${floor}`,
				`floor:${key}:${floor + 1}`,
				...walls.map((tag) => (tag.startsWith('wall:') ? `${tag}:${floor}` : tag))
			],
			districtIndex,
			zone: floorZone(floor, buried, clear),
			floor,
			center: [center[0], (floor + midpoint) * floorHeight, center[1]],
			volume: area * floorHeight
		};
	});
}

function floorRange(
	ring: readonly Vec3[],
	{ height, depth, floorHeight }: SpaceInputs
): FloorRange {
	const [groundMin, groundMax] = verticalBounds({ vertices: ring });
	const start = Math.ceil((groundMin - depth) / floorHeight - floorEpsilon);
	const end = Math.floor((groundMax + height) / floorHeight + floorEpsilon);
	if (start < -floorIndexLimit || end > floorIndexLimit) throw invalidFloor();
	return {
		start,
		end,
		buried: Math.floor(groundMin / floorHeight + floorEpsilon),
		clear: Math.ceil(groundMax / floorHeight - floorEpsilon)
	};
}

function floorZone(floor: number, buried: number, clear: number): number {
	if (floor >= clear) return CELL_ZONE_ABOVE;
	return floor < buried ? CELL_ZONE_BURIED : CELL_ZONE_CUT;
}

/** Signed shoelace moments in local XZ coordinates, including concave rings. */
function footprint(ring: readonly Vec3[]): { area: number; center: Point } {
	const points = ring.map(([x, , z]): Point => [x, z]);
	const [originX, originZ] = points[0];
	let twiceArea = 0;
	let momentX = 0;
	let momentZ = 0;
	points.forEach((start, i) => {
		const end = points[(i + 1) % points.length];
		const cross = turn(points[0], start, end);
		twiceArea += cross;
		momentX += (start[0] - originX + (end[0] - originX)) * cross;
		momentZ += (start[1] - originZ + (end[1] - originZ)) * cross;
	});
	if (twiceArea === 0) throw new RangeError('Grid cell footprint must have positive area');
	const divisor = polygonMomentDivisor * twiceArea;
	return {
		area: Math.abs(twiceArea) / polygonAreaDivisor,
		center: [originX + momentX / divisor, originZ + momentZ / divisor]
	};
}

function atHeight(ring: readonly Vec3[], y: number): Vec3[] {
	return ring.map(([x, , z]) => [x, y, z]);
}

function wallLoops(base: readonly number[]): number[][] {
	return base.map((start, i) => {
		const end = base[(i + 1) % base.length];
		return [start, start + base.length, end + base.length, end];
	});
}
