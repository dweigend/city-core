/** Clips power cells to world-Y floor intervals and absorbs tiny end slabs. */

import {
	type ConvexCell,
	cellMetrics,
	clipPolyhedron,
	type Vec3,
	verticalBounds
} from './polyhedron.ts';
import type { CellMetrics } from './polyhedron-metrics.ts';
import { maxCellsPerZone } from './space-options.ts';

/** End slabs below this fraction of a nominal floor slab merge into the next slice. */
const endSlabVolumeRatio = 1e-6;
/** Smallest retained floor end slab, in cubic meters. */
export const minimumSliceVolume = 1e-4;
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
export function sliceFloors(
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

function invalidFloor(): RangeError {
	return new RangeError('Grid elevations and Space dimensions exceed the signed floor index range');
}
