/** Finds dry ground extrema and samples a read-only Space for block roof limits. */

import { bounds, center, contains, edges, type Point, type Ring } from '../grid/planar-geometry.ts';
import { terrainTrace } from '../grid/terrain-trace.ts';
import { containingFloor } from '../space/floor-slices.ts';
import type { Space } from '../space/space.ts';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import { sampleGround } from '../terrain/waterline.ts';

interface Survey {
	/** Minimum and maximum ground elevation in meters. */
	readonly low: number;
	readonly high: number;
	/** Optional sampled upper limit in world Y meters. */
	readonly roofLimit?: number;
}

/** Piecewise affine extrema occur at raster vertices or at stops on a polygon edge. */
export function surveyBlock(
	surface: TerrainSurface,
	pieces: readonly Ring[],
	space?: Space
): Survey | undefined {
	let low = Infinity;
	let high = -Infinity;
	const dry = (point: Point) => {
		const { gap, height } = sampleGround(surface, point);
		low = Math.min(low, height);
		high = Math.max(high, height);
		return gap >= 0;
	};
	for (const piece of pieces) {
		if (!piece.every(dry)) return;
		if (!edges(piece).every((side) => terrainTrace(surface, ...side).every(dry))) return;
		if (!dryInterior(piece, surface, dry)) return;
	}
	if (!space) return { low, high };
	const limits = pieces
		.map((piece) => roofAt(space, piece, high))
		.filter((value): value is number => value !== undefined);
	return limits.length ? { low, high, roofLimit: Math.min(...limits) } : { low, high };
}

function dryInterior(ring: Ring, surface: TerrainSurface, dry: (point: Point) => boolean): boolean {
	const { min, max } = bounds(ring);
	const { spacing, size } = surface;
	const index = (value: number) =>
		Math.ceil(Math.max(-size / 2, Math.min(size / 2, value)) / spacing);
	const left = index(min[0]);
	const near = index(min[1]);
	const columns = index(max[0]) - left;
	const rows = index(max[1]) - near;
	for (let i = 0; i < columns * rows; i++) {
		const point: Point = [
			(left + (i % columns)) * spacing,
			(near + Math.floor(i / columns)) * spacing
		];
		if (contains(ring, point) && !dry(point)) return false;
	}
	return true;
}

const boundTolerance = 1e-4;
const boundSteps = 16;

/** Caps roof height at Space's ceiling and contiguous volume without deleting blocks. */
function roofAt(space: Space, ring: Ring, high: number): number | undefined {
	const { floorHeight } = space.complex;
	const site = center(ring);
	const ceiling = (point: Point) => space.ceilingAt(...point) ?? Infinity;
	const limit = Math.min(ceiling(site), ...ring.map(ceiling));
	const inside = (height: number) => space.cellAt(site[0], height, site[1]) !== undefined;
	const firstClear = (containingFloor(high, floorHeight) + 1) * floorHeight;
	let lowBound = high;
	let top = Infinity;
	if (inside(high)) top = firstClear;
	else if (inside(firstClear)) {
		lowBound = firstClear;
		top = firstClear + floorHeight;
	}
	while (top < limit && inside(top)) {
		lowBound = top;
		top += floorHeight;
	}
	let capped = Math.min(limit, top);
	if (Number.isFinite(top) && capped > lowBound && !inside(capped - boundTolerance)) {
		capped = bisectTop(lowBound, capped, inside);
	}
	return Number.isFinite(capped) ? Math.max(high, capped) : undefined;
}

function bisectTop(low: number, high: number, inside: (height: number) => boolean): number {
	let bottom = low;
	let top = high;
	for (let step = 0; step < boundSteps; step++) {
		const middle = (bottom + top) / 2;
		if (inside(middle)) bottom = middle;
		else top = middle;
	}
	return bottom;
}
