/** Validates authored parcels and joins their shared sides before district clipping. */

import type { Pattern } from './border-chain.ts';
import {
	area,
	type Bounds,
	bounds,
	distance,
	type Edge,
	edges,
	mix,
	onEdge,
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
import { edgeStops, tilePattern } from './tile-clipping.ts';

/** Preserves winding and optional closure in the serialized input. */
export function readPolygons(value: unknown): Shape {
	if (!Array.isArray(value) || !value.length) {
		throw new RangeError('Grid polygons must be a nonempty array of rings');
	}
	const polygons = Array.from(value, readRegion);
	const parcels = polygons.map((ring) => {
		const shape = counterclockwise(ring);
		return { shape, sides: edges(shape), box: bounds(shape) };
	});
	for (const [i, first] of parcels.entries()) {
		for (let j = i + 1; j < parcels.length; j++) {
			checkPair(first, parcels[j], i, j);
		}
	}
	return Object.freeze(polygons);
}

/** Fits four pentagons and a central diamond to the region's bounding box. */
export function defaultPolygons(region: Ring): Shape {
	const { min, max } = bounds(region);
	const corners: Ring = [min, [max[0], min[1]], max, [min[0], max[1]]];
	const middle = mix(min, max, 0.5);
	const stops = edges(corners).map((edge) => mix(...edge, 0.5));
	const diamond = stops.map((point) => mix(point, middle, 0.6));
	const parcels = corners.map((corner, i) => {
		const previous = (i + corners.length - 1) % corners.length;
		return [corner, stops[i], diamond[i], diamond[previous], stops[previous]];
	});
	return Object.freeze(
		[...parcels, diamond].map((ring) => Object.freeze(ring.map((point) => Object.freeze(point))))
	);
}

/** Inserts opposite parcel corners on long sides so partial contacts get reciprocal twins. */
export function polygonsPattern(polygons: Shape, pool: PointPool): Pattern {
	const rings = polygons.map((polygon) =>
		counterclockwise(polygon).map((point) => pool.weld(point))
	);
	const vertices = [...new Set(rings.flat())];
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
	return tilePattern(tiles, pool);
}

interface Parcel {
	readonly box: Bounds;
	readonly shape: Ring;
	readonly sides: Edge[];
}

function counterclockwise(polygon: Ring): Ring {
	const ring = openRing(polygon);
	return area(ring) > 0 ? ring : [...ring].reverse();
}

function checkPair(first: Parcel, second: Parcel, i: number, j: number): void {
	if (!overlaps(first.box, second.box, tolerance)) return;
	if (
		first.sides.some((side) => enters(side, second)) ||
		second.sides.some((side) => enters(side, first))
	) {
		throw new RangeError(`Grid polygons[${i}] and polygons[${j}] must have disjoint interiors`);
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
	const interior = vertices.filter(
		(point) => !side.includes(point) && onEdge(point, side, epsilon)
	);
	return [
		side[0],
		...interior.sort((first, second) => parameter(first, side) - parameter(second, side))
	];
}
