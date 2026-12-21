/** Growable indexed facade streams with explicit outward winding and optional smooth normals. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { Vec2, Vec3 } from '../../ports.ts';
import type { FacadeMeshBuffers, MaterialRole } from '../facade/facade-types.ts';

/**
 * Per-vertex `matMeta` channels:
 * - Hull & members: `[role, toneIndex (INDUSTRIAL_TONE), finish (INDUSTRIAL_FINISH), 0]`
 * - Glazing (`Role.glass | Role.door`): `[role, widthMeters, heightMeters, pane (INDUSTRIAL_PANE)]`
 * - Distant LOD 2 (`Role.distant`): `[Role.distant, bayCount, storeyCount, 0]`
 */
export type IndustrialMeta = readonly [MaterialRole, number, number, number];

/** World-space vertex with metric or cell UVs and an optional smooth normal. */
export interface IndustrialVertex {
	readonly position: Vec3;
	readonly uv: Vec2;
	readonly normal?: Vec3;
}

type Triangle = readonly [IndustrialVertex, IndustrialVertex, IndustrialVertex];
type Quad = readonly [IndustrialVertex, IndustrialVertex, IndustrialVertex, IndustrialVertex];

const MIN_CROSS_SQUARED = 1e-28;

/** One indexed FrontSide output stream. */
export class IndustrialMeshWriter {
	private positions = new Float32Array(768);
	private normals = new Float32Array(768);
	private uvs = new Float32Array(512);
	private matMeta = new Float32Array(1024);
	private indices = new Uint32Array(384);
	private vertexCount = 0;
	private indexCount = 0;
	private readonly firstNormal = new Vector3();
	private readonly secondNormal = new Vector3();
	private readonly edge = new Vector3();

	/** Emits a triangle with winding corrected against the requested face direction. */
	triangle(vertices: Triangle, outward: Vec3, meta: IndustrialMeta): void {
		const direction = this.orient(vertices, outward, this.firstNormal);
		if (!direction) return;
		this.append(vertices, this.firstNormal, meta, [
			0,
			direction > 0 ? 1 : 2,
			direction > 0 ? 2 : 1
		]);
	}

	/** Shares corners across a planar quad; folded quads retain independent flat normals. */
	quad(vertices: Quad, outward: Vec3, meta: IndustrialMeta): void {
		const [first, second, third, fourth] = vertices;
		const front: Triangle = [first, second, third];
		const back: Triangle = [first, third, fourth];
		const a = this.orient(front, outward, this.firstNormal);
		const b = this.orient(back, outward, this.secondNormal);
		if (a === b && a && this.firstNormal.dot(this.secondNormal) > 0.999999) {
			this.append(
				vertices,
				this.firstNormal,
				meta,
				a > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]
			);
			return;
		}
		this.triangle(front, outward, meta);
		this.triangle(back, outward, meta);
	}

	/** Exposes the tight used prefixes without copying. */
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

	private orient(vertices: Triangle, outward: Vec3, out: Vector3): number {
		const [origin, second, third] = vertices;
		edgeVector(out, origin.position, second.position);
		edgeVector(this.edge, origin.position, third.position);
		out.cross(this.edge);
		if (out.lengthSq() <= MIN_CROSS_SQUARED) return 0;
		const dot = out.x * outward[0] + out.y * outward[1] + out.z * outward[2];
		if (!dot) return 0;
		const direction = Math.sign(dot);
		out.normalize().multiplyScalar(direction);
		return direction;
	}

	private append(
		vertices: readonly IndustrialVertex[],
		normal: Vector3,
		meta: IndustrialMeta,
		indices: readonly number[]
	): void {
		const start = this.vertexCount;
		this.reserve(start + vertices.length, this.indexCount + indices.length);
		for (const vertex of vertices) this.writeVertex(vertex, normal, meta);
		for (const index of indices) this.indices[this.indexCount++] = start + index;
	}

	private writeVertex(vertex: IndustrialVertex, flat: Vector3, meta: IndustrialMeta): void {
		const index = this.vertexCount++;
		this.positions.set(vertex.position, index * 3);
		this.uvs.set(vertex.uv, index * 2);
		this.matMeta.set(meta, index * 4);
		if (vertex.normal) {
			this.edge
				.set(...vertex.normal)
				.normalize()
				.toArray(this.normals, index * 3);
			return;
		}
		flat.toArray(this.normals, index * 3);
	}

	private reserve(vertices: number, indices: number): void {
		if (vertices * 3 > this.positions.length) {
			this.positions = grow(this.positions, vertices * 3);
			this.normals = grow(this.normals, vertices * 3);
			this.uvs = grow(this.uvs, vertices * 2);
			this.matMeta = grow(this.matMeta, vertices * 4);
		}
		if (indices > this.indices.length) this.indices = grow(this.indices, indices);
	}
}

function edgeVector(out: Vector3, start: Vec3, end: Vec3): void {
	out.set(
		Math.fround(end[0]) - Math.fround(start[0]),
		Math.fround(end[1]) - Math.fround(start[1]),
		Math.fround(end[2]) - Math.fround(start[2])
	);
}

function grow<T extends Float32Array | Uint32Array>(data: T, minSize: number): T {
	const result = new (data.constructor as new (size: number) => T)(
		Math.max(data.length * 2, minSize)
	);
	result.set(data);
	return result;
}
