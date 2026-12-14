/** Clips power cells to world-Y floor intervals and culls degenerate slabs. */

import {
	type ConvexCell,
	cellMetrics,
	clipPolyhedron,
	type Vec3,
	verticalBounds
} from './polyhedron.ts';
import type { CellMetrics } from './polyhedron-metrics.ts';
import { maxCellsPerZone } from './space-options.ts';

/** Maximum distance in meters at which a near-endpoint floor cut can be degenerate. */
const floorSnapTolerance = 1e-3;
/** Minimum representable slab volume in cubic meters. */
const minCellVolume = 1e-10;
const floorIndexLimit = 2 ** 31;
const up: Vec3 = [0, 1, 0];
const down: Vec3 = [0, -1, 0];

/** One convex slab, its signed world-Y address and measured volume. */
export interface FloorSlice {
	readonly cell: ConvexCell;
	readonly floor: number;
	readonly metrics: CellMetrics;
	readonly snapped?: boolean;
}

/** Slices a convex cell at absolute world datums, using exact floor provenance. */
export function sliceFloors(cell: ConvexCell, key: string, floorHeight: number): FloorSlice[] {
	const { start, stop, snapBottom, snapTop } = sliceRange(cell, floorHeight);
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
		if (metrics.volume <= minCellVolume) continue;
		const snapped = (floor === start && snapBottom) || (floor + 1 === stop && snapTop);
		slices.push({ cell: slab, floor, metrics, snapped });
	}
	return slices;
}

function sliceRange(cell: ConvexCell, floorHeight: number) {
	const [low, high] = verticalBounds(cell);
	const first = floorIndex(low, floorHeight);
	const last = Math.ceil(high / floorHeight);
	const end = high > last * floorHeight ? last + 1 : last;
	if (end > floorIndexLimit) throw invalidFloor();
	const snapBottom =
		end - first > 1 &&
		snapsFloor(cell, up, (first + 1) * floorHeight - low, (first + 1) * floorHeight);
	const snapTop =
		end - first > 1 + Number(snapBottom) &&
		snapsFloor(cell, down, high - (end - 1) * floorHeight, -(end - 1) * floorHeight);
	const start = first + Number(snapBottom);
	const stop = end - Number(snapTop);
	return { start, stop, snapBottom, snapTop };
}

/** A near-extremum cut that creates only a degenerate cap snaps to the cell's endpoint. */
function snapsFloor(cell: ConvexCell, normal: Vec3, gap: number, offset: number): boolean {
	if (gap > floorSnapTolerance) return false;
	const tip = clipPolyhedron(cell, normal, offset, 'snap');
	return !tip || cellMetrics(tip).volume <= minCellVolume;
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

function invalidFloor(): RangeError {
	return new RangeError('Grid elevations and Space dimensions exceed the signed floor index range');
}
