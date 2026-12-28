/**
 * Reusable corner buffer for convex polygons on a wall: cutting along planes and dropping corners
 * without an area. All steps keep the counterclockwise order, so closed surfaces stay closed.
 */

/**
 * Wall-local position and unnormalized smooth normal; a zero normal means flat shading. The optional
 * `s` and `t` replace the metric UVs; all vertices of a polygon carry them, or none.
 */
export type Vertex = readonly [
	x: number,
	y: number,
	z: number,
	nx: number,
	ny: number,
	nz: number,
	s?: number,
	t?: number
];

/** Cutting plane `values[axis] = offset`, with `axis` 0 for `x` and 2 for `z`. */
export interface CutPlane {
	readonly axis: 0 | 2;
	readonly offset: number;
}

/** Numbers per corner in `Polygon.values`, in the order of `Vertex`. */
export const CORNER_SIZE = 8;
/** Numbers per corner in `Polygon.bends`: cross product of both edges and its length. */
const BEND_SIZE = 4;
/** Corners closer than this are merged, in meters. */
const MIN_EDGE = 2e-4;
/** Twice the smallest corner triangle in square meters; flatter corners are dropped. */
const MIN_CORNER = 2e-6;
/** Largest polygon to load; each of the five cutting planes adds at most one corner. */
const MAX_LOADED = 8;
const MAX_CORNERS = MAX_LOADED + 5;

/** Mutable convex polygon that is refilled for every face instead of allocating vertices. */
export class Polygon {
	/** Corners of `CORNER_SIZE` numbers each. */
	readonly values = new Float64Array(MAX_CORNERS * CORNER_SIZE);
	/** Corner normals of `BEND_SIZE` numbers each, valid after `tidy()` or `bend()`. */
	readonly bends = new Float64Array(MAX_CORNERS * BEND_SIZE);
	count = 0;
	/** Whether the corners bring normals; otherwise the polygon is shaded flat. */
	isSmooth = false;
	/** Whether the corners bring their own UVs. */
	isTextured = false;
	/** Extent along the wall and in depth in meters, valid after `bound()` or `clip()`. */
	minX = 0;
	maxX = 0;
	minZ = 0;
	maxZ = 0;

	/** Begins a polygon whose `count` corners follow through `place()` or a loft grid. */
	start(count: number, isSmooth: boolean): void {
		this.count = count;
		this.isSmooth = isSmooth;
		this.isTextured = false;
	}

	/** Sets the position of one corner. */
	place(corner: number, x: number, y: number, z: number): void {
		const start = corner * CORNER_SIZE;
		this.values[start] = x;
		this.values[start + 1] = y;
		this.values[start + 2] = z;
	}

	/** Replaces all corners by 3 to 8 `vertices`; throws a `RangeError` for more. */
	load(vertices: readonly Vertex[]): void {
		if (vertices.length > MAX_LOADED) throw new RangeError('vertices: expected at most 8 corners');
		this.start(vertices.length, true);
		this.isTextured = vertices[0][6] !== undefined;
		for (let i = 0; i < vertices.length; i++) {
			const vertex = vertices[i];
			for (let j = 0; j < CORNER_SIZE; j++) this.values[i * CORNER_SIZE + j] = vertex[j] ?? 0;
		}
	}

	/** Updates the extent after `values` changed. */
	bound(): void {
		const { values, count } = this;
		let minX = Infinity;
		let maxX = -Infinity;
		let minZ = Infinity;
		let maxZ = -Infinity;
		for (let i = 0; i < count * CORNER_SIZE; i += CORNER_SIZE) {
			const x = values[i];
			const z = values[i + 2];
			if (x < minX) minX = x;
			if (x > maxX) maxX = x;
			if (z < minZ) minZ = z;
			if (z > maxZ) maxZ = z;
		}
		this.minX = minX;
		this.maxX = maxX;
		this.minZ = minZ;
		this.maxZ = maxZ;
	}

	/** Whether the polygon lies in the wall plane, where the mitre moves nothing. */
	get isFlush(): boolean {
		return this.minZ > -MIN_EDGE && this.maxZ < MIN_EDGE;
	}

	/** Whether corners lie strictly on both sides of a plane. */
	crosses({ axis, offset }: CutPlane): boolean {
		if (axis === 0) return this.minX < offset && this.maxX > offset;
		return this.minZ < offset && this.maxZ > offset;
	}

	/** Becomes the part of `source` on one `side` of a plane: `1` above and `-1` below it. */
	clip(source: Polygon, { axis, offset }: CutPlane, side: 1 | -1): this {
		const { values, count } = source;
		this.start(0, source.isSmooth);
		this.isTextured = source.isTextured;
		for (let i = 0; i < count; i++) {
			const start = i * CORNER_SIZE;
			const next = i + 1 < count ? start + CORNER_SIZE : 0;
			const from = side * (values[start + axis] - offset);
			const to = side * (values[next + axis] - offset);
			if (from >= 0) this.push(values, start, start, 0);
			if (from * to < 0) this.push(values, start, next, from / (from - to));
		}
		this.bound();
		return this;
	}

	/** Moves all corners onto the end plane `x`, where only the flat normal is valid. */
	flatten(x: number): void {
		this.isSmooth = false;
		for (let i = 0; i < this.count; i++) this.values[i * CORNER_SIZE] = x;
		this.bound();
	}

	/** Merges coincident corners and drops collinear ones, so every fan triangle has an area. */
	tidy(): void {
		for (let spare = this.bend(); spare >= 0; spare = this.bend()) this.remove(spare);
	}

	/** Drops one corner. */
	remove(corner: number): void {
		const start = corner * CORNER_SIZE;
		this.values.copyWithin(start, start + CORNER_SIZE, this.count * CORNER_SIZE);
		this.count--;
	}

	/** Updates `bends`; returns the first corner without an area of its own, or `-1`. */
	bend(): number {
		const { values, bends, count } = this;
		const last = (count - 1) * CORNER_SIZE;
		let spare = -1;
		let x = values[0] - values[last];
		let y = values[1] - values[last + 1];
		let z = values[2] - values[last + 2];
		for (let i = 0; i < count; i++) {
			const start = i * CORNER_SIZE;
			const next = i + 1 < count ? start + CORNER_SIZE : 0;
			const u = values[next] - values[start];
			const v = values[next + 1] - values[start + 1];
			const w = values[next + 2] - values[start + 2];
			const nx = y * w - z * v;
			const ny = z * u - x * w;
			const nz = x * v - y * u;
			const size = Math.sqrt(nx * nx + ny * ny + nz * nz);
			const bend = i * BEND_SIZE;
			bends[bend] = nx;
			bends[bend + 1] = ny;
			bends[bend + 2] = nz;
			bends[bend + 3] = size;
			const isSpare = size < MIN_CORNER || Math.sqrt(u * u + v * v + w * w) < MIN_EDGE;
			if (isSpare && spare < 0) spare = i;
			x = u;
			y = v;
			z = w;
		}
		return spare;
	}

	/** Cosine between the triangles at two opposite corners of a quad. */
	foldBetween(corner: number, opposite: number): number {
		const { bends } = this;
		const a = corner * BEND_SIZE;
		const b = opposite * BEND_SIZE;
		const product = bends[a] * bends[b] + bends[a + 1] * bends[b + 1] + bends[a + 2] * bends[b + 2];
		return product / (bends[a + 3] * bends[b + 3]);
	}

	/** Appends the point at share `t` between two corners of `values`. */
	private push(values: Float64Array, from: number, to: number, t: number): void {
		const start = this.count * CORNER_SIZE;
		for (let j = 0; j < CORNER_SIZE; j++) {
			const value = values[from + j];
			this.values[start + j] = value + (values[to + j] - value) * t;
		}
		this.count++;
	}
}
