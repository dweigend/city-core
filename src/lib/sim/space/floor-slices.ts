/** Clips power cells to world-Y floor intervals and samples the ground. */

import { Earcut } from 'three/src/extras/Earcut.js';
import { type GridMesh, POSITION_STRIDE } from '../grid/grid-mesh.ts';
import { type Point, turn } from '../grid/planar-geometry.ts';
import {
	type ConvexCell,
	clipPolyhedron,
	minimumVolume,
	planeTolerance,
	type Vec3,
	verticalBounds
} from './polyhedron.ts';
import { type CellMetrics, cellMetrics } from './polyhedron-metrics.ts';
import { CELL_ZONE_ABOVE, CELL_ZONE_BURIED, CELL_ZONE_CUT } from './space-complex.ts';
import { maxCellsPerZone, type SpaceInputs } from './space-options.ts';

/** Exclusive bound of the signed floor index. */
export const floorIndexLimit = 2 ** 31;
const up: Vec3 = [0, 1, 0];
const down: Vec3 = [0, -1, 0];

/** One convex slab, its signed world-Y address and measured volume. */
export interface FloorSlice {
	readonly cell: ConvexCell;
	readonly floor: number;
	readonly metrics: CellMetrics;
}

interface Corner {
	readonly point: Point;
	readonly height: number;
}

type Triangle = readonly [Corner, Corner, Corner];

const triangleSize = 3;
const surfaces = new WeakMap<GridMesh, Map<number, Triangle[]>>();

/** Slices on the shared floor planes, or keeps the whole cell on the floor of its centroid. */
export function createSlices(
	cell: ConvexCell,
	key: string,
	{ floorHeight, sliceFloors: sliced }: SpaceInputs
): FloorSlice[] {
	if (sliced) return sliceFloors(cell, key, floorHeight);
	const metrics = cellMetrics(cell);
	return metrics.volume <= minimumVolume
		? []
		: [{ cell, metrics, floor: floorIndex(metrics.centroid[1], floorHeight) }];
}

/** Intersects each cell with the same half-open world-Y slabs. */
function sliceFloors(cell: ConvexCell, key: string, floorHeight: number): FloorSlice[] {
	const [low, high] = verticalBounds(cell);
	const start = floorIndex(low, floorHeight);
	const end = Math.ceil(high / floorHeight);
	if (end > floorIndexLimit) throw invalidFloor();
	if (end - start > maxCellsPerZone)
		throw new RangeError(`Cell "${key}" exceeds maxCellsPerZone (${maxCellsPerZone})`);
	const slices: FloorSlice[] = [];
	for (let floor = start; floor < end; floor++) {
		const top = clipPolyhedron(cell, up, (floor + 1) * floorHeight, `floor:${key}:${floor + 1}`);
		const slab = top && clipPolyhedron(top, down, -floor * floorHeight, `floor:${key}:${floor}`);
		if (!slab) continue;
		const metrics = cellMetrics(slab);
		if (metrics.volume <= minimumVolume) continue;
		const tags = slab.tags.map((tag) =>
			tag.startsWith('power:') || tag.startsWith('wall:') ? `${tag}@${floor}` : tag
		);
		slices.push({ cell: { ...slab, tags }, floor, metrics });
	}
	return slices;
}

/** Samples the piecewise-linear ground height at a point in a surviving Grid ring. */
export function sampleGround(
	mesh: GridMesh,
	cell: number,
	x: number,
	z: number
): number | undefined {
	if (cell < 0) return undefined;
	const surface = surfaces.get(mesh) ?? new Map<number, Triangle[]>();
	surfaces.set(mesh, surface);
	const triangles = surface.get(cell) ?? triangulateRing(mesh, cell);
	surface.set(cell, triangles);
	for (const triangle of triangles) {
		const height = sampleTriangle(triangle, [x, z]);
		if (height !== undefined) return height;
	}
	return undefined;
}

/** Classifies a cell against the sampled ground height as CELL_ZONE_*. */
export function terrainZone(cell: ConvexCell, ground: number): number {
	const [low, high] = verticalBounds(cell);
	if (low >= ground - planeTolerance) return CELL_ZONE_ABOVE;
	return high <= ground + planeTolerance ? CELL_ZONE_BURIED : CELL_ZONE_CUT;
}

function floorIndex(y: number, floorHeight: number): number {
	const floor = containingFloor(y, floorHeight);
	if (floor < -floorIndexLimit || floor >= floorIndexLimit) throw invalidFloor();
	return floor;
}

/** Finds an interval for a query, including heights outside the packed index range. */
export function containingFloor(y: number, floorHeight: number): number {
	const approximate = Math.floor(y / floorHeight);
	let floor = approximate;
	if (y < approximate * floorHeight) floor--;
	else if (y >= (approximate + 1) * floorHeight) floor++;
	return floor;
}

/** Reports a floor index outside the signed 32-bit range. */
export function invalidFloor(): RangeError {
	return new RangeError('Grid elevations and Space dimensions exceed the signed floor index range');
}

function triangulateRing(mesh: GridMesh, cell: number): Triangle[] {
	const sides = mesh.cellVertex.subarray(mesh.cellStart[cell], mesh.cellStart[cell + 1]);
	const corners = Array.from(sides, (vertex): Corner => {
		const index = vertex * POSITION_STRIDE;
		return {
			point: [mesh.position[index], mesh.position[index + 2]],
			height: mesh.position[index + 1]
		};
	});
	const indices = Earcut.triangulate(corners.flatMap(({ point }) => point));
	const triangles: Triangle[] = [];
	for (let i = 0; i < indices.length; i += triangleSize) {
		triangles.push([corners[indices[i]], corners[indices[i + 1]], corners[indices[i + 2]]]);
	}
	return triangles;
}

function sampleTriangle([first, second, third]: Triangle, point: Point): number | undefined {
	const base = turn(first.point, second.point, third.point);
	if (base === 0) return undefined;
	const u = turn(point, second.point, third.point) / base;
	const v = turn(first.point, point, third.point) / base;
	const w = 1 - u - v;
	if (Math.min(u, v, w) < -planeTolerance) return undefined;
	return u * first.height + v * second.height + w * third.height;
}
