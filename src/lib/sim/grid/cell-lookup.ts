/** Locates the cell under a point through a uniform bucket index built once per mesh. */

import { clamp } from 'three/src/math/MathUtils.js';
import { type GridMesh, POSITION_STRIDE } from './grid-mesh.ts';
import { meshPoints } from './mesh-boundary.ts';
import { type Bounds, bounds, type Point } from './planar-geometry.ts';

interface CellBuckets {
	/** Smallest vertex X and Z in meters, the corner of the first bucket. */
	readonly origin: Point;
	/** Bucket side length in meters. */
	readonly pitch: number;
	/** Bucket counts along X and Z. */
	readonly columns: number;
	readonly rows: number;
	/** Row-major buckets listing every overlapping cell in ascending mesh order. */
	readonly buckets: readonly number[][];
}

/** Average number of cells per bucket, trading memory for fewer ring tests. */
const CELLS_PER_BUCKET = 1;

/** Padding of cell bounds relative to the farthest coordinate, far above Float64 rounding. */
const BOUNDS_PADDING = 2 ** -23;

/** Roundoff budget for subtracting endpoints and intersecting a Float64 query with a side. */
const EDGE_ROUNDOFF = 8 * Number.EPSILON;

const indexes = new WeakMap<GridMesh, CellBuckets>();

/** Finds the first containing ring by mesh index, or -1 outside the grid.
 * Throws RangeError for nonfinite coordinates. */
export function locateCell(mesh: GridMesh, x: number, z: number): number {
	if (!Number.isFinite(x) || !Number.isFinite(z))
		throw new RangeError('Grid x and z must be finite');
	if (!mesh.cellKeys.length) return -1;
	mesh = mesh.planarSource ?? mesh;
	const index = indexes.get(mesh) ?? buildBuckets(mesh);
	const column = axisBucket(x, index.origin[0], index.pitch, index.columns);
	const row = axisBucket(z, index.origin[1], index.pitch, index.rows);
	const candidates = index.buckets[row * index.columns + column];
	return candidates.find((cell) => insideRing(mesh, cell, x, z)) ?? -1;
}

/** Sizes square buckets to the mean cell area. A frozen mesh never invalidates its index. */
function buildBuckets(mesh: GridMesh): CellBuckets {
	const points = meshPoints(mesh);
	const { min, max } = bounds(points);
	const width = max[0] - min[0];
	const depth = max[1] - min[1];
	const target = mesh.cellKeys.length / CELLS_PER_BUCKET;
	// Avoid a mostly empty index on very long, narrow districts.
	const pitch = Math.max(Math.sqrt((width * depth) / target), width / target, depth / target);
	const columns = Math.ceil(width / pitch);
	const rows = Math.ceil(depth / pitch);
	const buckets = Array.from({ length: columns * rows }, (): number[] => []);
	const index: CellBuckets = { origin: min, pitch, columns, rows, buckets };
	const padding = BOUNDS_PADDING * Math.max(...min.map(Math.abs), ...max.map(Math.abs));
	mesh.cellKeys.forEach((_, cell) => {
		insertCell(index, cellBounds(mesh, points, cell), padding, cell);
	});
	indexes.set(mesh, index);
	return index;
}

function cellBounds(mesh: GridMesh, points: readonly Point[], cell: number): Bounds {
	const ring = mesh.cellVertex.subarray(mesh.cellStart[cell], mesh.cellStart[cell + 1]);
	return bounds(Array.from(ring, (vertex) => points[vertex]));
}

/** Lists the cell in every bucket its padded bounds touch. */
function insertCell(index: CellBuckets, box: Bounds, padding: number, cell: number): void {
	const { origin, pitch, columns, rows, buckets } = index;
	const left = axisBucket(box.min[0] - padding, origin[0], pitch, columns);
	const right = axisBucket(box.max[0] + padding, origin[0], pitch, columns);
	const near = axisBucket(box.min[1] - padding, origin[1], pitch, rows);
	const far = axisBucket(box.max[1] + padding, origin[1], pitch, rows);
	const span = right - left + 1;
	const count = span * (far - near + 1);
	for (let i = 0; i < count; i++) {
		buckets[(near + Math.floor(i / span)) * columns + left + (i % span)].push(cell);
	}
}

/** Monotonic in the coordinate, so a point inside padded bounds lands in a listed bucket. */
function axisBucket(value: number, origin: number, pitch: number, count: number): number {
	return clamp(Math.floor((value - origin) / pitch), 0, count - 1);
}

/** Counts edges on a ring boundary as inside, so the lowest index wins on a shared edge. */
function insideRing(mesh: GridMesh, cell: number, x: number, z: number): boolean {
	const { position, cellStart, cellVertex } = mesh;
	const limit = cellStart[cell + 1];
	let start = POSITION_STRIDE * cellVertex[limit - 1];
	let inside = false;
	for (let side = cellStart[cell]; side < limit; side++) {
		const end = POSITION_STRIDE * cellVertex[side];
		const startX = position[start];
		const startZ = position[start + 2];
		const endX = position[end];
		const endZ = position[end + 2];
		const cross = (endX - startX) * (z - startZ) - (endZ - startZ) * (x - startX);
		const slack =
			EDGE_ROUNDOFF * Math.max(Math.abs(startX), Math.abs(startZ), Math.abs(endX), Math.abs(endZ));
		if (
			Math.abs(cross) <= slack * (Math.abs(endX - startX) + Math.abs(endZ - startZ)) &&
			between(x, startX, endX, slack) &&
			between(z, startZ, endZ, slack)
		)
			return true;
		if (startZ > z !== endZ > z && cross > 0 === endZ > startZ) inside = !inside;
		start = end;
	}
	return inside;
}

function between(value: number, start: number, end: number, slack: number): boolean {
	return value >= Math.min(start, end) - slack && value <= Math.max(start, end) + slack;
}
