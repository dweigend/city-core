/** Mesh stream for organic surfaces: faces from a corner buffer with smooth, creased or flat normals. */

import type { Scope } from '../../../envelope/envelope-scope.ts';
import type { MaterialRole } from '../../facade/facade-types.ts';
import { MeshWriter } from '../../facade/mesh-writer.ts';
import { CORNER_SIZE, type Polygon } from './eco-polygon.ts';

/** Smallest cosine between a smooth and the flat normal; sharper edges (from 41°) stay creased. */
export const MIN_FACING = 0.75;

/** World-space axes `u`, `v`, `w` and origin of a wall, three numbers each. */
export type WallFrame = Float64Array;

/** Packs a scope into one typed array, which reads much faster than its four tuples. */
export function wallFrameOf({ u, v, w, origin }: Scope): WallFrame {
	return new Float64Array([u, v, w, origin].flat());
}

/** `MeshWriter` that takes tidy polygons without an intermediate vertex. */
export class EcoMeshWriter extends MeshWriter {
	/**
	 * Appends the triangle or quad of `size` consecutive corners from `first`, which wrap around the
	 * polygon and must span an area. A zero normal, or one whose cosine to the flat normal is not
	 * above `minFacing`, is replaced by the flat one, so winding and normal always agree.
	 */
	polygon(
		frame: WallFrame,
		role: MaterialRole,
		polygon: Polygon,
		first: number,
		size: 3 | 4,
		minFacing = MIN_FACING
	): void {
		if ((this.vertexCount + 4) * 3 > this.positions.length) this.grow(this.uvs.length);
		const start = this.vertexCount;
		for (let i = 0; i < size; i++) {
			this.corner(frame, role, polygon, ((first + i) % polygon.count) * CORNER_SIZE);
		}
		this.connect(start, start + 1, start + 2);
		if (size === 4) this.connect(start, start + 2, start + 3);
		this.shadeFlat(start, size);
		if (!polygon.isSmooth) return;
		for (let i = 0; i < size; i++) {
			const corner = ((first + i) % polygon.count) * CORNER_SIZE;
			this.shadeSmooth(frame, polygon.values, corner, start + i, minFacing);
		}
	}

	/** Appends one vertex without its normal. */
	private corner(frame: WallFrame, role: MaterialRole, polygon: Polygon, i: number): void {
		const { positions, uvs, matMeta } = this;
		const { values, isTextured } = polygon;
		const index = this.vertexCount++;
		const x = values[i];
		const y = values[i + 1];
		const z = values[i + 2];
		positions[index * 3] = frame[0] * x + frame[3] * y + frame[6] * z + frame[9];
		positions[index * 3 + 1] = frame[1] * x + frame[4] * y + frame[7] * z + frame[10];
		positions[index * 3 + 2] = frame[2] * x + frame[5] * y + frame[8] * z + frame[11];
		uvs[index * 2] = isTextured ? values[i + 6] : x;
		uvs[index * 2 + 1] = isTextured ? values[i + 7] : y;
		matMeta[index * 4] = role;
		matMeta[index * 4 + 1] = this.drift;
		matMeta[index * 4 + 2] = this.phase;
		matMeta[index * 4 + 3] = this.visibility;
	}

	private connect(a: number, b: number, c: number): void {
		const { indices } = this;
		indices[this.indexCount++] = a;
		indices[this.indexCount++] = b;
		indices[this.indexCount++] = c;
	}

	/** Gives all corners the normal of the last triangle, measured on the stored positions. */
	private shadeFlat(start: number, size: number): void {
		const { positions, normals } = this;
		const a = start * 3;
		const c = (start + size - 1) * 3;
		const b = c - 3;
		const x = positions[b] - positions[a];
		const y = positions[b + 1] - positions[a + 1];
		const z = positions[b + 2] - positions[a + 2];
		const u = positions[c] - positions[a];
		const v = positions[c + 1] - positions[a + 1];
		const w = positions[c + 2] - positions[a + 2];
		const nx = y * w - z * v;
		const ny = z * u - x * w;
		const nz = x * v - y * u;
		const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
		for (let i = a; i <= c; i += 3) {
			normals[i] = nx / length;
			normals[i + 1] = ny / length;
			normals[i + 2] = nz / length;
		}
	}

	/** Turns the flat normal of vertex `index` into the wall-local one of a corner if they agree. */
	private shadeSmooth(
		frame: WallFrame,
		values: Float64Array,
		corner: number,
		index: number,
		minFacing: number
	): void {
		const { normals } = this;
		const x = values[corner + 3];
		const y = values[corner + 4];
		const z = values[corner + 5];
		const length = Math.sqrt(x * x + y * y + z * z);
		if (length === 0) return;
		const nx = (frame[0] * x + frame[3] * y + frame[6] * z) / length;
		const ny = (frame[1] * x + frame[4] * y + frame[7] * z) / length;
		const nz = (frame[2] * x + frame[5] * y + frame[8] * z) / length;
		const i = index * 3;
		if (nx * normals[i] + ny * normals[i + 1] + nz * normals[i + 2] <= minFacing) return;
		normals[i] = nx;
		normals[i + 1] = ny;
		normals[i + 2] = nz;
	}
}
