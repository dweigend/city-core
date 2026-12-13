/** Validates authored parcels and joins their shared sides before district clipping. */

import type { Cell } from './cell-frame.ts';
import {
	area,
	type Bounds,
	bounds,
	distance,
	type Edge,
	edges,
	interiorPoints,
	mix,
	openRing,
	overlaps,
	type Point,
	parameter,
	type Ring,
	type Shape,
	tolerance
} from './planar-geometry.ts';
import type { PointPool } from './point-pool.ts';
import { membership } from './region-boundary.ts';
import { readRegion } from './region-validation.ts';
import { clipTiles, edgeStops } from './tile-clipping.ts';

/** Preserves winding and optional closure in the serialized input. */
export function readPolygons(value: unknown): Shape {
	if (!Array.isArray(value) || !value.length) {
		throw new RangeError('Grid polygons must be a nonempty array of rings');
	}
	const polygons = Array.from(value, readRegion);
	const parcels = polygons.map((ring, index) => {
		const shape = counterclockwise(ring);
		return { index, shape, sides: edges(shape), box: bounds(shape) };
	});
	parcels.sort((first, second) => first.box.min[0] - second.box.min[0]);
	for (const i of parcels.keys()) checkNeighbors(parcels, i);
	return Object.freeze(polygons);
}

/** Inserts opposite parcel corners on long sides so partial contacts get reciprocal twins. */
export function polygonsPattern(polygons: Shape, pool: PointPool, shape: Shape): Cell[] {
	const rings = polygons.map((polygon) =>
		counterclockwise(polygon).map((point) => pool.weld(point))
	);
	const vertices = [...new Set(rings.flat())].sort((first, second) => first[0] - second[0]);
	const tiles = rings.map((ring, index) => {
		if (new Set(ring).size !== ring.length || area(ring) <= pool.epsilon ** 2) {
			throw new RangeError(
				'Grid polygons must retain distinct vertices and area at Float32 precision'
			);
		}
		const sides = edges(ring);
		const joined = sides.flatMap((side) => sideVertices(side, vertices, pool.epsilon));
		return { key: `polygon/${index}`, ring: joined };
	});
	return clipTiles(tiles, shape, pool);
}

interface Parcel {
	/** Original input index before sorting by horizontal extent. */
	readonly index: number;
	readonly box: Bounds;
	readonly shape: Ring;
	readonly sides: Edge[];
}

function counterclockwise(polygon: Ring): Ring {
	const ring = openRing(polygon);
	return area(ring) > 0 ? ring : [...ring].reverse();
}

function checkNeighbors(parcels: readonly Parcel[], i: number): void {
	const first = parcels[i];
	const limit = first.box.max[0] + tolerance;
	for (let j = i + 1; j < parcels.length && parcels[j].box.min[0] <= limit; j++) {
		checkPair(first, parcels[j]);
	}
}

function checkPair(first: Parcel, second: Parcel): void {
	if (!overlaps(first.box, second.box, tolerance)) return;
	if (
		first.sides.some((side) => enters(side, second)) ||
		second.sides.some((side) => enters(side, first))
	) {
		throw new RangeError(
			`Grid polygons[${first.index}] and polygons[${second.index}] must have disjoint interiors`
		);
	}
}

// Both interiors lie to the left on coincident edges with the same direction.
function enters(side: Edge, parcel: Parcel): boolean {
	const stops = edgeStops(side, parcel.sides, tolerance).sort((first, second) => first - second);
	let start = side[0];
	for (const fraction of [...stops, 1]) {
		const end = mix(...side, fraction);
		if (distance(start, end) <= tolerance) continue;
		const [left] = membership([parcel.shape], parcel.sides, [start, end], tolerance);
		if (left) return true;
		start = end;
	}
	return false;
}

function sideVertices(side: Edge, vertices: Ring, epsilon: number): Point[] {
	const interior = [...interiorPoints(side, vertices, epsilon)];
	return [
		side[0],
		...interior.sort((first, second) => parameter(first, side) - parameter(second, side))
	];
}
