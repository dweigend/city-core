/** One `EnvelopeSet` prototype: grammar shading plus lazily built instanced LOD 0/1/2 draws. */

import {
	BufferAttribute,
	BufferGeometry,
	type Group,
	InstancedBufferAttribute,
	InstancedMesh
} from 'three/webgpu';
import type { Envelope } from '../sim/envelope/envelope.ts';
import type { EnvelopeAttributes, Scope } from '../sim/envelope/envelope-scope.ts';
import type { FacadeLod, FacadeMesh } from '../sim/grammars/index.ts';
import { type FacadeKind, structuralChange } from './facade-draw.ts';
import type { EnvelopeOverrides } from './facades/facade-overrides.ts';
import type { FacadeShading } from './facades/facade-shading.ts';
import { FACADE_ATTRIBUTES } from './facades/facade-stream.ts';
import { INSTANCE_WARMTH } from './facades/historic-material.ts';

const LODS: readonly FacadeLod[] = [0, 1, 2];

/**
 * Instanced draws of one prototype, one per LOD. Structure changes only mark geometry stale;
 * a LOD is rebuilt when instances first need it, so far tiers never pay for near relief.
 */
export class PrototypeDraw {
	private readonly shading: FacadeShading;
	private meshes: InstancedMesh[] = [];
	private warmths: InstancedBufferAttribute[] = [];
	private readonly stale = [true, true, true];
	private source?: Envelope;
	private roots?: readonly Scope[];
	private seed?: number;
	private params?: EnvelopeAttributes;
	private builds = 0;

	/** Creates the shading; draws are allocated by the first `sync()`. */
	constructor(
		private readonly group: Group,
		private readonly kind: FacadeKind
	) {
		this.shading = kind.createShading(true);
	}

	/** Number of LOD geometry builds so far; uniform-cadence changes leave it unchanged. */
	get buildCount(): number {
		return this.builds;
	}

	/**
	 * Scene cadence: keeps resolved params and marks every LOD stale on a structural change.
	 *
	 * @param params - Prototype params with the set's overlay merged on top.
	 * @param capacity - Placements of this prototype; grows the instance buffers when exceeded.
	 */
	sync(prototype: Envelope, params: EnvelopeAttributes, capacity: number): void {
		this.shading.setValues(params);
		const structural =
			prototype !== this.source ||
			prototype.roots !== this.roots ||
			prototype.seed !== this.seed ||
			structuralChange(this.kind, params, this.params);
		this.source = prototype;
		this.roots = prototype.roots;
		this.seed = prototype.seed;
		this.params = params;
		if (structural) this.stale.fill(true);
		if (capacity > (this.warmths[0]?.count ?? 0)) this.allocate(capacity);
	}

	/** Frame cadence: live uniforms and renderer overrides only. */
	track(overrides: Readonly<EnvelopeOverrides>): void {
		this.shading.track(overrides);
	}

	/** Empties every LOD before a new camera layout. */
	begin(): void {
		for (const mesh of this.meshes) mesh.count = 0;
	}

	/** Appends one placement to a LOD draw; `warmth < 0` keeps the authored warmth. */
	place(lod: FacadeLod, transforms: Float32Array, index: number, warmth: number): void {
		const mesh = this.meshes[lod];
		const slot = mesh.count++;
		const matrices = mesh.instanceMatrix.array;
		for (let k = 0; k < 16; k++) matrices[slot * 16 + k] = transforms[index * 16 + k];
		this.warmths[lod].array[slot] = warmth;
	}

	/** Builds needed stale LODs and uploads the used instance prefixes. */
	finish(): void {
		for (const lod of LODS) {
			const mesh = this.meshes[lod];
			mesh.visible = mesh.count > 0;
			if (!mesh.visible) continue;
			if (this.stale[lod]) this.build(lod);
			upload(mesh.instanceMatrix, mesh.count * 16);
			upload(this.warmths[lod], mesh.count);
		}
	}

	/** Releases geometry, instance buffers and both materials; repeated calls are harmless. */
	dispose(): void {
		this.release();
		this.shading.dispose();
	}

	private build(lod: FacadeLod): void {
		if (!this.source) return;
		const mesh = this.meshes[lod];
		const geometry = mergeStreams(this.kind.build(this.source, { lod, params: this.params }));
		geometry.setAttribute(INSTANCE_WARMTH, this.warmths[lod]);
		releaseGeometry(mesh.geometry);
		mesh.geometry = geometry;
		this.stale[lod] = false;
		this.builds++;
	}

	private allocate(capacity: number): void {
		this.release();
		this.warmths = LODS.map(() => instanceAttribute(capacity));
		this.meshes = LODS.map(() => {
			const mesh = new InstancedMesh(new BufferGeometry(), this.shading.opaque, capacity);
			mesh.frustumCulled = mesh.castShadow = false;
			mesh.receiveShadow = true;
			mesh.count = 0;
			mesh.visible = false;
			this.group.add(mesh);
			return mesh;
		});
		this.stale.fill(true);
	}

	private release(): void {
		for (const mesh of this.meshes) {
			mesh.removeFromParent();
			mesh.geometry.dispose();
			mesh.dispose();
		}
		this.meshes = [];
	}
}

/** Opaque relief and glazing in one indexed geometry, so each LOD is a single draw. */
function mergeStreams({ opaque, glass }: FacadeMesh): BufferGeometry {
	const geometry = new BufferGeometry();
	const base = opaque.vertexCount;
	for (const [name, key, size] of FACADE_ATTRIBUTES) {
		const array = new Float32Array((base + glass.vertexCount) * size);
		array.set(opaque[key]);
		array.set(glass[key], base * size);
		geometry.setAttribute(name, new BufferAttribute(array, size));
	}
	const indices = new Uint32Array(opaque.indices.length + glass.indices.length);
	indices.set(opaque.indices);
	const offset = opaque.indices.length;
	for (let i = 0; i < glass.indices.length; i++) indices[offset + i] = glass.indices[i] + base;
	geometry.setIndex(new BufferAttribute(indices, 1));
	return geometry;
}

/** Static usage on purpose: three.js re-uploads every dynamic attribute each frame. */
function instanceAttribute(capacity: number): InstancedBufferAttribute {
	return new InstancedBufferAttribute(new Float32Array(capacity), 1);
}

/** Detaches the instance attribute first so a rebuild keeps its buffer for the next geometry. */
function releaseGeometry(geometry: BufferGeometry): void {
	geometry.deleteAttribute(INSTANCE_WARMTH);
	geometry.dispose();
}

function upload(attribute: BufferAttribute, count: number): void {
	attribute.clearUpdateRanges();
	attribute.addUpdateRange(0, count);
	attribute.needsUpdate = true;
}
