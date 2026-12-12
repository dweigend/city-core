/** Shares Float32 positions across all district boundaries and cell interiors. */

import { distance, type Point, type Ring } from './planar-geometry.ts';

const FLOAT32_FRACTION_BITS = 23;
const WELD_ULPS = 2;
const OFFSETS = [-1, 0, 1];
const NEIGHBORS = OFFSETS.flatMap((x) => OFFSETS.map((z) => [x, z]));

/** Welds within two units in the last place at the scale of the root region. */
export class PointPool {
	/** Weld radius in meters, shared by topology and frame predicates. */
	readonly epsilon: number;
	private readonly buckets = new Map<string, Point[]>();
	private readonly canonical = new WeakMap<Point, Point>();

	/** Sets one precision for the full mesh, including its smallest districts. */
	constructor(region: Ring) {
		const extent = region.reduce(
			(largest, [x, z]) => Math.max(largest, Math.abs(x), Math.abs(z)),
			0
		);
		this.epsilon = WELD_ULPS * 2 ** (Math.floor(Math.log2(extent)) - FLOAT32_FRACTION_BITS);
	}

	/** Returns the same point object for equivalent positions in neighboring buckets. */
	weld(input: Point): Point {
		const known = this.canonical.get(input);
		if (known) return known;
		const point: Point = [Math.fround(input[0]), Math.fround(input[1])];
		const x = Math.floor(point[0] / this.epsilon);
		const z = Math.floor(point[1] / this.epsilon);
		const match = this.findNearby(point, x, z) ?? this.insert(point, x, z);
		this.canonical.set(input, match);
		return match;
	}

	private findNearby(point: Point, x: number, z: number): Point | undefined {
		for (const [i, j] of NEIGHBORS) {
			const bucket = this.buckets.get(`${x + i},${z + j}`);
			const match = bucket?.find((other) => distance(point, other) <= this.epsilon);
			if (match) return match;
		}
	}

	private insert(point: Point, x: number, z: number): Point {
		const key = `${x},${z}`;
		const bucket = this.buckets.get(key) ?? [];
		bucket.push(point);
		this.buckets.set(key, bucket);
		this.canonical.set(point, point);
		return point;
	}
}
