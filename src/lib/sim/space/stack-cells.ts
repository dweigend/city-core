/** Extrudes Grid cell rings between consecutive world-Y floor planes. */

import { EDGE_CLASS_BORDER } from '../grid/edge-classes.ts';
import { type GridMesh, POSITION_STRIDE } from '../grid/grid-mesh.ts';
import { type Point, turn } from '../grid/planar-geometry.ts';
import type { Vec3 } from './polyhedron.ts';
import type { SpaceBorders } from './seam-segments.ts';
import {
	CELL_ZONE_ABOVE,
	CELL_ZONE_BURIED,
	CELL_ZONE_CUT,
	type DraftCell
} from './space-complex.ts';
import type { SpaceInputs } from './space-options.ts';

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
const floorIndexLimit = 2 ** 31;
const polygonAreaDivisor = 2;
const polygonMomentDivisor = 3;
const midpoint = 0.5;

/** Emits prisms only in the selected districts, retaining the current Grid half-edges. */
export function buildStackCells(
	{ mesh, roles, seamKeys }: SpaceBorders,
	zones: ReadonlyMap<number, SpaceInputs>
): DraftCell[] {
	return mesh.cellKeys.flatMap((key, index) => {
		const districtIndex = mesh.district[index];
		const zone = zones.get(districtIndex);
		if (zone?.pattern !== 'stack') return [];
		const sides = mesh.cellVertex.subarray(mesh.cellStart[index], mesh.cellStart[index + 1]);
		const ring = Array.from(sides, (vertex): Vec3 => {
			const offset = POSITION_STRIDE * vertex;
			return [mesh.position[offset], mesh.position[offset + 1], mesh.position[offset + 2]];
		});
		const walls = Array.from(sides, (_, i) => {
			const side = mesh.cellStart[index] + i;
			const seam = seamKeys.get(side);
			return seam === undefined ? wallTag(mesh, roles, side) : `seam:${seam}`;
		});
		return extrudeColumn({ key, districtIndex, ring, walls }, zone);
	});
}

function wallTag(mesh: GridMesh, roles: Uint8Array, side: number): string {
	if (roles[side] === EDGE_CLASS_BORDER) return `border:${side}`;
	const twin = mesh.twin[side];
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
	let groundMin = Infinity;
	let groundMax = -Infinity;
	for (const [, y] of ring) {
		groundMin = Math.min(groundMin, y);
		groundMax = Math.max(groundMax, y);
	}
	const start = Math.ceil((groundMin - depth) / floorHeight - floorEpsilon);
	const end = Math.floor((groundMax + height) / floorHeight + floorEpsilon);
	if (start < -floorIndexLimit || end > floorIndexLimit)
		throw new RangeError(
			'Grid elevations and Space dimensions exceed the signed floor index range'
		);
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
