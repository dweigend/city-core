/** Clips power cells to world-Y floor intervals, absorbs tiny end slabs and samples the ground. */

import { Earcut } from 'three/src/extras/Earcut.js';
import { type GridMesh, POSITION_STRIDE } from '../grid/grid-mesh.ts';
import { type Point, turn } from '../grid/planar-geometry.ts';
import {
	type ConvexCell,
	clipPolyhedron,
	planeTolerance,
	type Vec3,
	verticalBounds
} from './polyhedron.ts';
import { type CellMetrics, cellMetrics } from './polyhedron-metrics.ts';
import { CELL_ZONE_ABOVE, CELL_ZONE_BURIED, CELL_ZONE_CUT } from './space-complex.ts';
import { maxCellsPerZone, type SpaceInputs } from './space-options.ts';

/** End slabs below this fraction of a nominal floor slab merge into the next slice. */
const endSlabVolumeRatio = 1e-6;
/** Smallest retained floor end slab, in cubic meters. */
export const minimumSliceVolume = 1e-4;
/** Exclusive bound of the signed floor index. */
export const floorIndexLimit = 2 ** 31;
const up: Vec3 = [0, 1, 0];
const down: Vec3 = [0, -1, 0];

/** One convex slab, its signed world-Y address and measured volume. */
export interface FloorSlice {
	readonly cell: ConvexCell;
	readonly floor: number;
	readonly metrics: CellMetrics;
	readonly snapped?: boolean;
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
	{ cellSize, floorHeight, sliceFloors: sliced }: SpaceInputs
): FloorSlice[] {
	if (sliced) return sliceFloors(cell, key, floorHeight, cellSize);
	const metrics = cellMetrics(cell);
	return [{ cell, metrics, floor: floorIndex(metrics.centroid[1], floorHeight) }];
}

/** Slices a convex cell at absolute world datums, using exact floor provenance. */
function sliceFloors(
	cell: ConvexCell,
	key: string,
	floorHeight: number,
	cellSize: number
): FloorSlice[] {
	const minSlabVolume = Math.max(
		minimumSliceVolume,
		endSlabVolumeRatio * cellSize * cellSize * floorHeight
	);
	const { start, stop, snapBottom, snapTop } = sliceRange(cell, floorHeight, minSlabVolume);
	if (stop - start > maxCellsPerZone)
		throw new RangeError(`Cell "${key}" exceeds maxCellsPerZone (${maxCellsPerZone})`);
	const slices: FloorSlice[] = [];
	for (let floor = start; floor < stop; floor++) {
		const capped =
			floor + 1 === stop
				? cell
				: clipPolyhedron(cell, up, (floor + 1) * floorHeight, `floor:${key}:${floor + 1}`);
		const slab =
			!capped || floor === start
				? capped
				: clipPolyhedron(capped, down, -floor * floorHeight, `floor:${key}:${floor}`);
		if (!slab) continue;
		const metrics = cellMetrics(slab);
		if (metrics.volume <= 0) continue;
		const snapped = (floor === start && snapBottom) || (floor + 1 === stop && snapTop);
		slices.push({ cell: slab, floor, metrics, snapped });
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

function sliceRange(cell: ConvexCell, floorHeight: number, minSlabVolume: number) {
	const [low, high] = verticalBounds(cell);
	const first = floorIndex(low, floorHeight);
	const last = Math.ceil(high / floorHeight);
	const end = high > last * floorHeight ? last + 1 : last;
	if (end > floorIndexLimit) throw invalidFloor();
	// A convex cap contains a scaled copy of the cell about its extreme vertex.
	const maxGap =
		end - first > 1 ? (high - low) * Math.cbrt(minSlabVolume / cellMetrics(cell).volume) : 0;
	const bottom = (first + 1) * floorHeight;
	const top = (end - 1) * floorHeight;
	const snapBottom =
		end - first > 1 && bottom - low <= maxGap && snapsFloor(cell, up, bottom, minSlabVolume);
	const snapTop =
		end - first > 1 + Number(snapBottom) &&
		high - top <= maxGap &&
		snapsFloor(cell, down, -top, minSlabVolume);
	const start = first + Number(snapBottom);
	const stop = end - Number(snapTop);
	return { start, stop, snapBottom, snapTop };
}

/** Absorbs the cap by omitting its cut plane, keeping the full geometry and volume. */
function snapsFloor(cell: ConvexCell, normal: Vec3, offset: number, minVolume: number): boolean {
	const tip = clipPolyhedron(cell, normal, offset, 'snap');
	return !tip || cellMetrics(tip).volume <= minVolume;
}

/** Returns the signed index of the half-open interval containing a world height. */
export function floorIndex(y: number, floorHeight: number): number {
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
