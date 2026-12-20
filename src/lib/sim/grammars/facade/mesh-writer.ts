/** Growable indexed triangle stream with flat unit normals, metric UVs and per-vertex material meta. */

import type { Matrix4 } from 'three/src/math/Matrix4.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import type { FacadeMeshBuffers, MaterialRole } from './facade-types.ts';

/** Twice the minimum triangle area, tested on Float32 positions as the GPU sees them. */
const MIN_CROSS_LENGTH = 1e-14;

/** One growable stream per material pass; `drift`, `phase` and `visibility` fill `matMeta.yzw`. */
export class MeshWriter {
	/** Per-vertex tint drift written to `matMeta.y`. */
	drift = 0;
	/** Per-vertex phase written to `matMeta.z`. */
	phase = 0;
	/** Per-vertex visibility written to `matMeta.w`. */
	visibility = 1;
	private readonly point = new Vector3();
	private positions: Float32Array;
	private normals: Float32Array;
	private uvs: Float32Array;
	private matMeta: Float32Array;
	private indices: Uint32Array;
	private vertexCount = 0;
	private indexCount = 0;

	/**
	 * Allocates the initial buffers; they double on demand.
	 *
	 * @param capacity - Initial vertex capacity, a positive integer.
	 */
	constructor(capacity = 8192) {
		this.positions = new Float32Array(capacity * 3);
		this.normals = new Float32Array(capacity * 3);
		this.uvs = new Float32Array(capacity * 2);
		this.matMeta = new Float32Array(capacity * 4);
		this.indices = new Uint32Array(capacity * 2);
	}

	/**
	 * Emits a planar quad from 12 corner coordinates `(x, y, z) × 4` in the scope's metric local
	 * frame (x along, y up, z outward). Repeating the third corner yields a triangle; zero-area
	 * halves are dropped.
	 */
	face(frame: Matrix4, role: MaterialRole, corners: ArrayLike<number>): void {
		if ((this.vertexCount + 4) * 3 > this.positions.length) this.reserve();
		const start = this.vertexCount;
		for (let corner = 0; corner < 12; corner += 3) {
			this.vertex(frame, role, corners[corner], corners[corner + 1], corners[corner + 2]);
		}
		const first = this.triangle(start, start + 1, start + 2);
		const second = this.triangle(start, start + 2, start + 3);
		if (!second) this.vertexCount--;
		if (!first && !second) this.vertexCount = start;
	}

	/** Overwrites the UVs of the last quad with a normalized facade cell for distant shading. */
	cells(left: number, right: number, floor: number): void {
		const i = this.vertexCount * 2 - 8;
		this.uvs[i] = left;
		this.uvs[i + 6] = left;
		this.uvs[i + 2] = right;
		this.uvs[i + 4] = right;
		this.uvs[i + 1] = floor;
		this.uvs[i + 3] = floor;
		this.uvs[i + 5] = floor + 1;
		this.uvs[i + 7] = floor + 1;
	}

	/** Exposes the used prefix of every buffer without copying. */
	finish(): FacadeMeshBuffers {
		const vertexCount = this.vertexCount;
		return {
			positions: this.positions.subarray(0, vertexCount * 3),
			normals: this.normals.subarray(0, vertexCount * 3),
			uvs: this.uvs.subarray(0, vertexCount * 2),
			matMeta: this.matMeta.subarray(0, vertexCount * 4),
			indices: this.indices.subarray(0, this.indexCount),
			vertexCount,
			triangleCount: this.indexCount / 3
		};
	}

	private vertex(frame: Matrix4, role: MaterialRole, x: number, y: number, z: number): void {
		const index = this.vertexCount++;
		this.point
			.set(x, y, z)
			.applyMatrix4(frame)
			.toArray(this.positions, index * 3);
		this.uvs[index * 2] = x;
		this.uvs[index * 2 + 1] = y;
		this.matMeta[index * 4] = role;
		this.matMeta[index * 4 + 1] = this.drift;
		this.matMeta[index * 4 + 2] = this.phase;
		this.matMeta[index * 4 + 3] = this.visibility;
	}

	/** Appends one triangle and writes its unit normal to the whole quad; false when degenerate. */
	private triangle(a: number, b: number, c: number): boolean {
		const positions = this.positions;
		const i = a * 3;
		const j = b * 3;
		const third = c * 3;
		const x = positions[j] - positions[i];
		const y = positions[j + 1] - positions[i + 1];
		const z = positions[j + 2] - positions[i + 2];
		const u = positions[third] - positions[i];
		const v = positions[third + 1] - positions[i + 1];
		const w = positions[third + 2] - positions[i + 2];
		const nx = y * w - z * v;
		const ny = z * u - x * w;
		const nz = x * v - y * u;
		const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
		if (length <= MIN_CROSS_LENGTH) return false;
		this.writeNormal(i, nx / length, ny / length, nz / length);
		this.indices[this.indexCount++] = a;
		this.indices[this.indexCount++] = b;
		this.indices[this.indexCount++] = c;
		return true;
	}

	/** The last non-degenerate half defines the flat normal of all four corners. */
	private writeNormal(start: number, x: number, y: number, z: number): void {
		for (let i = start; i < start + 12; i += 3) {
			this.normals[i] = x;
			this.normals[i + 1] = y;
			this.normals[i + 2] = z;
		}
	}

	private reserve(): void {
		this.positions = grow(this.positions);
		this.normals = grow(this.normals);
		this.uvs = grow(this.uvs);
		this.matMeta = grow(this.matMeta);
		this.indices = grow(this.indices);
	}
}

function grow<T extends Float32Array | Uint32Array>(data: T): T {
	const result = new (data.constructor as new (size: number) => T)(data.length * 2);
	result.set(data);
	return result;
}
