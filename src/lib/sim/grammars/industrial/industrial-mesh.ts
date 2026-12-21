/** Growable indexed facade streams with explicit outward winding and optional smooth normals. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { Vec2, Vec3 } from '../../ports.ts';
import type { FacadeMeshBuffers, MaterialRole } from '../facade/facade-types.ts';

/**
 * Per-vertex `matMeta` channels:
 * - Hull & members: `[role, toneIndex (INDUSTRIAL_TONE), finish (INDUSTRIAL_FINISH), 0]`
 * - Glazing (`Role.glass | Role.door`): `[role, widthMeters, heightMeters, pane]` with
 *   `pane = INDUSTRIAL_PANE + room * INDUSTRIAL_PANE_CODES` and one room key per glazed opening
 * - Distant LOD 2 (`Role.distant`): `[role, bayMeters, storeyMeters, wall]` with
 *   `wall = INDUSTRIAL_WALL + (storeys + bays * INDUSTRIAL_WALL_STOREYS) * INDUSTRIAL_WALL_CODES`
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
	private positions: Float32Array;
	private normals: Float32Array;
	private uvs: Float32Array;
	private matMeta: Float32Array;
	private indices: Uint32Array;
	private vertexCount = 0;
	private indexCount = 0;
	private readonly firstNormal = new Vector3();
	private readonly secondNormal = new Vector3();
	private readonly edge = new Vector3();

	/** Reserves the expected vertex count. Empty glazing streams allocate on first use. */
	constructor(capacity = 0) {
		this.positions = new Float32Array(capacity * 3);
		this.normals = new Float32Array(capacity * 3);
		this.uvs = new Float32Array(capacity * 2);
		this.matMeta = new Float32Array(capacity * 4);
		this.indices = new Uint32Array(capacity * 1.5);
	}

	/** Emits a triangle with winding corrected against the requested face direction. */
	triangle([first, second, third]: Triangle, outward: Vec3, meta: IndustrialMeta): void {
		const direction = this.orient(first, second, third, outward, this.firstNormal);
		if (direction) this.append(first, second, third, this.firstNormal, direction, meta);
	}

	/** Shares corners across a planar quad. Each non-degenerate half of a fold keeps its normal. */
	quad([first, second, third, fourth]: Quad, outward: Vec3, meta: IndustrialMeta): void {
		const front = this.orient(first, second, third, outward, this.firstNormal);
		const back = this.orient(first, third, fourth, outward, this.secondNormal);
		if (front && front === back && this.firstNormal.dot(this.secondNormal) > 0.999999) {
			this.append(first, second, third, this.firstNormal, front, meta, fourth);
			return;
		}
		if (front) this.append(first, second, third, this.firstNormal, front, meta);
		if (back) this.append(first, third, fourth, this.secondNormal, back, meta);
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

	private orient(
		origin: IndustrialVertex,
		second: IndustrialVertex,
		third: IndustrialVertex,
		outward: Vec3,
		out: Vector3
	): number {
		edgeVector(out, origin.position, second.position);
		edgeVector(this.edge, origin.position, third.position);
		out.cross(this.edge);
		const squared = out.lengthSq();
		if (squared <= MIN_CROSS_SQUARED) return 0;
		const dot = out.x * outward[0] + out.y * outward[1] + out.z * outward[2];
		if (!dot) return 0;
		const direction = Math.sign(dot);
		out.multiplyScalar(direction / Math.sqrt(squared));
		return direction;
	}

	private append(
		first: IndustrialVertex,
		second: IndustrialVertex,
		third: IndustrialVertex,
		normal: Vector3,
		direction: number,
		meta: IndustrialMeta,
		fourth?: IndustrialVertex
	): void {
		const start = this.vertexCount;
		this.reserve(start + (fourth ? 4 : 3), this.indexCount + (fourth ? 6 : 3));
		this.writeVertex(first, normal, meta);
		this.writeVertex(second, normal, meta);
		this.writeVertex(third, normal, meta);
		this.indices[this.indexCount++] = start;
		this.indices[this.indexCount++] = start + (direction > 0 ? 1 : 2);
		this.indices[this.indexCount++] = start + (direction > 0 ? 2 : 1);
		if (!fourth) return;
		this.writeVertex(fourth, normal, meta);
		this.indices[this.indexCount++] = start;
		this.indices[this.indexCount++] = start + (direction > 0 ? 2 : 3);
		this.indices[this.indexCount++] = start + (direction > 0 ? 3 : 2);
	}

	private writeVertex(vertex: IndustrialVertex, flat: Vector3, meta: IndustrialMeta): void {
		const index = this.vertexCount++;
		const { position, uv, normal } = vertex;
		const direction = normal ? this.edge.fromArray(normal).normalize() : flat;
		this.positions[index * 3] = position[0];
		this.positions[index * 3 + 1] = position[1];
		this.positions[index * 3 + 2] = position[2];
		this.normals[index * 3] = direction.x;
		this.normals[index * 3 + 1] = direction.y;
		this.normals[index * 3 + 2] = direction.z;
		this.uvs[index * 2] = uv[0];
		this.uvs[index * 2 + 1] = uv[1];
		this.matMeta[index * 4] = meta[0];
		this.matMeta[index * 4 + 1] = meta[1];
		this.matMeta[index * 4 + 2] = meta[2];
		this.matMeta[index * 4 + 3] = meta[3];
	}

	private reserve(vertices: number, indices: number): void {
		if (vertices * 3 > this.positions.length) {
			vertices = Math.max(128, vertices);
			this.positions = grow(this.positions, vertices * 3);
			this.normals = grow(this.normals, vertices * 3);
			this.uvs = grow(this.uvs, vertices * 2);
			this.matMeta = grow(this.matMeta, vertices * 4);
		}
		if (indices > this.indices.length) this.indices = grow(this.indices, Math.max(192, indices));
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
