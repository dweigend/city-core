/** Mesh stream that copies vertices from another stream and adds the new ones of a cut. */

import type { FacadeMeshBuffers } from './facade-types.ts';
import { FacadeStream } from './mesh-writer.ts';

/** Position (0–2), normal (3–5), UV (6–7) and material meta (8–11) of one vertex. */
export type SeamVertex = readonly number[];

/** Attributes with their width and first component in a `SeamVertex`. */
const LAYOUT = [
	['positions', 3, 0],
	['normals', 3, 3],
	['uvs', 2, 6],
	['matMeta', 4, 8]
] as const;
const MIN_CAPACITY = 64;

/** Vertex between two others at share `t`, lifted exactly to height `y`. */
export function lerpVertex(a: SeamVertex, b: SeamVertex, t: number, y: number): SeamVertex {
	return a.map((value, i) => (i === 1 ? y : value + (b[i] - value) * t));
}

/** Output stream that drops the vertices that no kept triangle uses. */
export class SeamStream extends FacadeStream {
	private readonly copies: Int32Array;

	/** Reserves the size of `source`, which most cuts do not exceed. */
	constructor(private readonly source: FacadeMeshBuffers) {
		super();
		this.copies = new Int32Array(source.vertexCount).fill(-1);
		// Streams share vertices, so a capacity by triangles also covers their indices.
		this.grow(Math.max(MIN_CAPACITY, source.vertexCount, source.triangleCount * 2));
	}

	/** Reads one source vertex. */
	readonly read = (index: number): SeamVertex =>
		LAYOUT.flatMap(([name, size]) =>
			Array.from(this.source[name].subarray(index * size, (index + 1) * size))
		);

	/** Copies a source triangle and keeps the sharing of its vertices. */
	keep(corners: Uint32Array): void {
		this.reserve(3, 3);
		for (const index of corners) this.indices[this.indexCount++] = this.copyOf(index);
	}

	/** Appends a convex polygon as a fan. Fewer than three corners add nothing. */
	polygon(corners: readonly SeamVertex[]): void {
		if (corners.length < 3) return;
		this.reserve(corners.length, (corners.length - 2) * 3);
		const first = this.vertexCount;
		for (const corner of corners) this.append(corner);
		for (let i = 1; i < corners.length - 1; i++) {
			if (!hasArea(corners[0], corners[i], corners[i + 1])) continue;
			this.indices.set([first, first + i, first + i + 1], this.indexCount);
			this.indexCount += 3;
		}
	}

	private copyOf(index: number): number {
		if (this.copies[index] >= 0) return this.copies[index];
		const copy = this.vertexCount++;
		this.copies[index] = copy;
		for (const [name, size] of LAYOUT) copyRecord(this.source[name], index, this[name], copy, size);
		return copy;
	}

	private append(vertex: SeamVertex): void {
		const index = this.vertexCount++;
		for (const [name, size, first] of LAYOUT)
			this[name].set(vertex.slice(first, first + size), index * size);
	}

	private reserve(vertices: number, indices: number): void {
		const fits =
			(this.vertexCount + vertices) * 3 <= this.positions.length &&
			this.indexCount + indices <= this.indices.length;
		if (!fits) this.grow((this.positions.length / 3) * 2);
	}
}

function copyRecord(
	source: Float32Array,
	from: number,
	target: Float32Array,
	to: number,
	size: number
): void {
	for (let i = 0; i < size; i++) target[to * size + i] = source[from * size + i];
}

/** Rejects slivers that have no normal in 32-bit positions. */
function hasArea(a: SeamVertex, b: SeamVertex, c: SeamVertex): boolean {
	const [x, y, z] = [0, 1, 2].map((axis) => Math.fround(b[axis]) - Math.fround(a[axis]));
	const [u, v, w] = [0, 1, 2].map((axis) => Math.fround(c[axis]) - Math.fround(a[axis]));
	return Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u) > 1e-9;
}
