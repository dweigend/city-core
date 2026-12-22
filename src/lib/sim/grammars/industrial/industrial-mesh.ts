/** Material codes shared with the industrial shaders, and the indexed stream that carries them. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { Vec2, Vec3 } from '../../ports.ts';
import { type FacadeMeshBuffers, MaterialRole as Role } from '../facade/facade-types.ts';

/** Palette tones, written to `matMeta.y` on hull and member vertices. */
export const Tone = codes('wall', 'plinth', 'trim', 'roof', 'metal', 'accent', 'pipe', 'infill');
/** Surface finishes, written to `matMeta.z` on hull and member vertices. */
export const Finish = codes('cladding', 'matte', 'roof', 'interior', 'steel', 'pipe', 'louver');
/** Opening outlines, and the stride of the room key packed above them in `matMeta.w`. */
export const Pane = codes('rect', 'door', 'arch', 'round');
export const PANE_CODES = 4;
/** Distinct room keys, few enough that interpolated 32-bit floats round back to one of them. */
export const ROOMS = 1024;
/** Distant wall codes, and the strides of the storey and bay counts packed above them. */
export const Wall = codes('body', 'plinth', 'gate', 'crown');
export const WALL_CODES = 4;
export const WALL_STOREYS = 1024;

/** Named industrial tone and surface finish. */
export type ToneName = keyof typeof Tone;
export type FinishName = keyof typeof Finish;

/**
 * Per-vertex `matMeta` channels:
 * - Hull & members: `[role, Tone, Finish, 0]`
 * - Glazing (`Role.glass | Role.door`): `[role, widthMeters, heightMeters, pane]` with
 *   `pane = Pane + room * PANE_CODES` and one room key per glazed opening
 * - Distant LOD 2 (`Role.distant`): `[role, bayMeters, storeyMeters, wall]` with
 *   `wall = Wall + (storeys + bays * WALL_STOREYS) * WALL_CODES`
 */
export type Paint = readonly [Role, number, number, number];

/** World-space vertex with metric or cell UVs and an optional smooth normal. */
export interface Vertex {
	readonly position: Vec3;
	readonly uv: Vec2;
	readonly normal?: Vec3;
}
/** Corners in order around a quad. */
export type Quad = readonly [Vertex, Vertex, Vertex, Vertex];

const TONE_ROLES = { ...Role, pipe: Role.metal, infill: Role.spandrel };
const MIN_CROSS_SQUARED = 1e-28;
/** Smallest cosine between two triangle normals that still counts as one plane. */
const PLANAR = 0.999999;

/** Encodes a neutral role, tone index and geometry finish. */
export function paintOf(tone: ToneName, finish: FinishName): Paint {
	return [TONE_ROLES[tone], Tone[tone], Finish[finish], 0];
}

/** Fixed encodings of the industrial hull and of its slabs. */
export const PAINTS = Object.freeze({
	wall: paintOf('wall', 'cladding'),
	plinth: paintOf('plinth', 'cladding'),
	trim: paintOf('trim', 'matte'),
	steel: paintOf('metal', 'steel'),
	roof: paintOf('roof', 'roof'),
	spandrel: paintOf('infill', 'matte'),
	interior: paintOf('infill', 'interior'),
	cap: paintOf('trim', 'roof'),
	louver: paintOf('metal', 'louver')
});

/** Growable FrontSide output stream with explicit outward winding and optional smooth normals. */
export class IndustrialMeshWriter {
	private positions = new Float32Array();
	private normals = new Float32Array();
	private uvs = new Float32Array();
	private matMeta = new Float32Array();
	private indices = new Uint32Array();
	private vertexCount = 0;
	private indexCount = 0;
	private readonly firstNormal = new Vector3();
	private readonly secondNormal = new Vector3();
	private readonly edge = new Vector3();

	/** Reserves the expected vertex count. An empty stream allocates on first use. */
	constructor(capacity = 0) {
		if (capacity) this.grow(capacity);
	}

	/** Emits a face toward `outward`, split at a fold. A repeated third corner yields a triangle. */
	quad([first, second, third, fourth]: Quad, outward: Vec3, paint: Paint): void {
		const { firstNormal, secondNormal } = this;
		const front = this.orient(first, second, third, outward, firstNormal);
		const back = this.orient(first, third, fourth, outward, secondNormal);
		if (front && front === back && firstNormal.dot(secondNormal) > PLANAR) {
			const start = this.appendTriangle(first, second, third, firstNormal, front, paint);
			this.appendVertex(fourth, firstNormal, paint);
			this.appendIndices(start, start + 2, start + 3, back);
			return;
		}
		if (front) this.appendTriangle(first, second, third, firstNormal, front, paint);
		if (back) this.appendTriangle(first, third, fourth, secondNormal, back, paint);
	}

	/** Exposes the used prefix of every buffer without copying. */
	finish(): FacadeMeshBuffers {
		const { vertexCount, indexCount } = this;
		return {
			positions: this.positions.subarray(0, vertexCount * 3),
			normals: this.normals.subarray(0, vertexCount * 3),
			uvs: this.uvs.subarray(0, vertexCount * 2),
			matMeta: this.matMeta.subarray(0, vertexCount * 4),
			indices: this.indices.subarray(0, indexCount),
			vertexCount,
			triangleCount: indexCount / 3
		};
	}

	/** Writes the unit normal toward `outward`. Returns its winding, or 0 for a degenerate face. */
	private orient(origin: Vertex, second: Vertex, third: Vertex, outward: Vec3, out: Vector3) {
		setEdge(out, origin.position, second.position);
		setEdge(this.edge, origin.position, third.position);
		out.cross(this.edge);
		const squared = out.lengthSq();
		if (squared <= MIN_CROSS_SQUARED) return 0;
		const winding = Math.sign(out.x * outward[0] + out.y * outward[1] + out.z * outward[2]);
		out.multiplyScalar(winding / Math.sqrt(squared));
		return winding;
	}

	/** Appends one face and returns the index of its first vertex. */
	private appendTriangle(
		first: Vertex,
		second: Vertex,
		third: Vertex,
		flat: Vector3,
		winding: number,
		paint: Paint
	): number {
		const start = this.vertexCount;
		// Reserving the fourth corner of a quad as well keeps the growth check outside its vertices.
		if ((start + 4) * 3 > this.positions.length) this.grow(Math.max(128, (start + 4) * 2));
		this.appendVertex(first, flat, paint);
		this.appendVertex(second, flat, paint);
		this.appendVertex(third, flat, paint);
		this.appendIndices(start, start + 1, start + 2, winding);
		return start;
	}

	private appendVertex({ position, uv, normal }: Vertex, flat: Vector3, paint: Paint): void {
		const { positions, normals, uvs, matMeta } = this;
		const direction = normal ? this.edge.fromArray(normal).normalize() : flat;
		const i = this.vertexCount++;
		positions[i * 3] = position[0];
		positions[i * 3 + 1] = position[1];
		positions[i * 3 + 2] = position[2];
		normals[i * 3] = direction.x;
		normals[i * 3 + 1] = direction.y;
		normals[i * 3 + 2] = direction.z;
		uvs[i * 2] = uv[0];
		uvs[i * 2 + 1] = uv[1];
		matMeta[i * 4] = paint[0];
		matMeta[i * 4 + 1] = paint[1];
		matMeta[i * 4 + 2] = paint[2];
		matMeta[i * 4 + 3] = paint[3];
	}

	private appendIndices(first: number, second: number, third: number, winding: number): void {
		this.indices[this.indexCount++] = first;
		this.indices[this.indexCount++] = winding > 0 ? second : third;
		this.indices[this.indexCount++] = winding > 0 ? third : second;
	}

	/** Moves all streams to a new vertex capacity. A quad has 1.5 indices per vertex. */
	private grow(capacity: number): void {
		this.positions = grown(this.positions, capacity * 3);
		this.normals = grown(this.normals, capacity * 3);
		this.uvs = grown(this.uvs, capacity * 2);
		this.matMeta = grown(this.matMeta, capacity * 4);
		this.indices = grown(this.indices, capacity * 1.5);
	}
}

function codes<const Name extends string>(...names: readonly Name[]) {
	const entries = names.map((name, i) => [name, i]);
	return Object.freeze(Object.fromEntries(entries)) as Readonly<Record<Name, number>>;
}

/** Sets the edge between two positions, rounded as the GPU reads them. */
function setEdge(out: Vector3, start: Vec3, end: Vec3): void {
	out.set(
		Math.fround(end[0]) - Math.fround(start[0]),
		Math.fround(end[1]) - Math.fround(start[1]),
		Math.fround(end[2]) - Math.fround(start[2])
	);
}

function grown<T extends Float32Array | Uint32Array>(data: T, size: number): T {
	const result = new (data.constructor as new (size: number) => T)(size);
	result.set(data);
	return result;
}
