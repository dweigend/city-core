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

	/** Emits a face toward `outward`, split at a fold. A repeated third corner yields a triangle. */
	quad(corners: Quad, outward: Vec3, paint: Paint): void {
		const [first, second, third, fourth] = corners;
		const { firstNormal, secondNormal } = this;
		const front = this.orient(first, second, third, outward, firstNormal);
		const back = this.orient(first, third, fourth, outward, secondNormal);
		if (front && front === back && firstNormal.dot(secondNormal) > PLANAR) {
			this.append(corners, firstNormal, front, paint);
			return;
		}
		if (front) this.append([first, second, third], firstNormal, front, paint);
		if (back) this.append([first, third, fourth], secondNormal, back, paint);
	}

	/** Copies the used prefix of every buffer. */
	finish(): FacadeMeshBuffers {
		const { vertexCount, indexCount } = this;
		return {
			positions: this.positions.slice(0, vertexCount * 3),
			normals: this.normals.slice(0, vertexCount * 3),
			uvs: this.uvs.slice(0, vertexCount * 2),
			matMeta: this.matMeta.slice(0, vertexCount * 4),
			indices: this.indices.slice(0, indexCount),
			vertexCount,
			triangleCount: indexCount / 3
		};
	}

	/** Writes the unit normal toward `outward`. Returns its winding, or 0 for a degenerate face. */
	private orient(origin: Vertex, second: Vertex, third: Vertex, outward: Vec3, out: Vector3) {
		roundedEdge(out, origin.position, second.position);
		out.cross(roundedEdge(this.edge, origin.position, third.position));
		const squared = out.lengthSq();
		if (squared <= MIN_CROSS_SQUARED) return 0;
		const winding = Math.sign(out.x * outward[0] + out.y * outward[1] + out.z * outward[2]);
		out.multiplyScalar(winding / Math.sqrt(squared));
		return winding;
	}

	/** Appends a convex fan of corners. */
	private append(corners: readonly Vertex[], flat: Vector3, winding: number, paint: Paint): void {
		const start = this.vertexCount;
		this.reserve(start + corners.length);
		const { positions, uvs, matMeta } = this;
		for (const { position, uv, normal } of corners) {
			const i = this.vertexCount++;
			const direction = normal ? this.edge.fromArray(normal).normalize() : flat;
			for (let axis = 0; axis < 3; axis++) positions[i * 3 + axis] = position[axis];
			direction.toArray(this.normals, i * 3);
			for (let axis = 0; axis < 2; axis++) uvs[i * 2 + axis] = uv[axis];
			for (let channel = 0; channel < 4; channel++) matMeta[i * 4 + channel] = paint[channel];
		}
		for (let i = 2; i < corners.length; i++) {
			this.indices[this.indexCount++] = start;
			this.indices[this.indexCount++] = start + (winding > 0 ? i - 1 : i);
			this.indices[this.indexCount++] = start + (winding > 0 ? i : i - 1);
		}
	}

	/** Doubles full storage. A fan never has more than 1.5 indices per vertex. */
	private reserve(vertices: number): void {
		if (vertices * 3 <= this.positions.length) return;
		const capacity = Math.max(128, vertices * 2);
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

/** Edge between two positions, rounded as the GPU reads them. */
function roundedEdge(out: Vector3, start: Vec3, end: Vec3): Vector3 {
	const { fround } = Math;
	const [x, y, z] = [fround(end[0]), fround(end[1]), fround(end[2])];
	return out.set(x - fround(start[0]), y - fround(start[1]), z - fround(start[2]));
}

function grown<T extends Float32Array | Uint32Array>(data: T, size: number): T {
	const result = new (data.constructor as new (size: number) => T)(size);
	result.set(data);
	return result;
}
