/** One `EnvelopeSet` prototype: grammar shading plus lazily built instanced LOD 0/1/2 draws. */

import {
	Box3,
	BufferGeometry,
	type Group,
	InstancedBufferAttribute,
	InstancedMesh,
	Sphere,
	Vector3
} from 'three/webgpu';
import type { Envelope } from '../sim/envelope/envelope.ts';
import { reliefBounds } from '../sim/envelope/envelope-placement.ts';
import type { EnvelopeAttributes, Scope } from '../sim/envelope/envelope-scope.ts';
import type { FacadeLod } from '../sim/grammars/index.ts';
import { type FacadeKind, facadeGeometryKey, facadeKind } from './facade-draw.ts';
import type { EnvelopeOverrides } from './facades/facade-overrides.ts';
import { type FacadeShading, INSTANCE_TONE } from './facades/facade-shading.ts';
import { upload, writeFacade } from './facades/facade-stream.ts';

/** One retained batch. Geometry and instance data become dirty independently. */
interface Batch {
	readonly lod: FacadeLod;
	readonly mesh: InstancedMesh;
	readonly tones: InstancedBufferAttribute;
	/** Source placement per slot, or -1 until written for the current layout. */
	readonly placements: Int32Array;
	/** Key of the built geometry, or undefined before the first build and after a volume change. */
	builtKey?: string;
	/** Half-open interval of instance slots changed since the last submission. */
	first: number;
	end: number;
}

const EMPTY_TRANSFORMS = new Float32Array(0);
/** Share by which a full instance buffer grows. */
const GROWTH = 1.5;
const LODS: readonly FacadeLod[] = [0, 1, 2];
const box = new Box3();
const glazing = new Box3();
const bounds = new Sphere();

/**
 * Instanced draws of one prototype, one per LOD. Structure changes only outdate geometry keys;
 * a LOD is rebuilt when instances first need it, so far tiers never pay for near relief.
 */
export class PrototypeDraw {
	/** Local culling sphere: the relief bounds of the volume, grown to every built LOD. */
	readonly sphere = new Sphere();
	private readonly kind: FacadeKind;
	private readonly shading: FacadeShading;
	private batches: Batch[] = [];
	private transforms: Float32Array = EMPTY_TRANSFORMS;
	private source?: Envelope;
	private roots?: readonly Scope[];
	private params?: EnvelopeAttributes;
	/** Wanted geometry key per LOD. */
	private keys: readonly string[] = [];
	private builds = 0;

	/** Creates the shading, or throws `RangeError` for an unknown `facade`; no draws yet. */
	constructor(
		private readonly group: Group,
		readonly facade: string
	) {
		this.kind = facadeKind(facade);
		this.shading = this.kind.createShading(true);
	}

	/** Number of LOD geometry builds so far; uniform-cadence changes leave it unchanged. */
	get buildCount(): number {
		return this.builds;
	}

	/**
	 * Scene cadence: keeps resolved params and the geometry each LOD needs to show them.
	 *
	 * @param params - Prototype params with the set's overlay merged on top.
	 * @param capacity - Placements of this prototype; grows the instance buffers when exceeded.
	 * @returns Whether any visible LOD needs rebuilding, even with a still camera.
	 */
	sync(prototype: Envelope, params: EnvelopeAttributes, capacity: number): boolean {
		const effective = this.kind.instancedParams?.(params) ?? params;
		this.shading.setValues(effective, prototype.seed);
		const resized = prototype.roots !== this.roots;
		const keys = LODS.map((lod) =>
			facadeGeometryKey(this.kind.grammar, prototype.seed, effective, lod)
		);
		const structural = resized || keys.some((key, lod) => key !== this.keys[lod]);
		this.source = prototype;
		this.roots = prototype.roots;
		this.keys = keys;
		this.params = effective;
		if (resized) {
			this.resetBounds(prototype);
			for (const batch of this.batches) batch.builtKey = undefined;
		}
		const available = this.batches[0]?.tones.count ?? 0;
		const grow = capacity > available;
		if (grow) this.allocate(grownCapacity(available, capacity));
		return structural || grow;
	}

	/** Frame cadence: live uniforms and renderer overrides only. */
	track(overrides: Readonly<EnvelopeOverrides>): void {
		this.shading.track(overrides);
	}

	/** Empties every LOD before a new camera layout. */
	begin(transforms: Float32Array): void {
		if (this.transforms !== transforms) {
			this.transforms = transforms;
			for (const batch of this.batches) batch.placements.fill(-1);
		}
		for (const batch of this.batches) batch.mesh.count = 0;
	}

	/** Appends one placement to a LOD draw; `tone < 0` keeps the authored tone. */
	place(lod: FacadeLod, index: number, tone: number): void {
		const batch = this.batches[lod];
		const slot = batch.mesh.count++;
		if (batch.placements[slot] === index) return;
		batch.placements[slot] = index;
		batch.first = Math.min(batch.first, slot);
		batch.end = Math.max(batch.end, slot + 1);
		const matrices = batch.mesh.instanceMatrix.array;
		for (let i = 0; i < 16; i++) matrices[slot * 16 + i] = this.transforms[index * 16 + i];
		batch.tones.array[slot] = tone;
	}

	/**
	 * Builds needed stale LODs and uploads the used instance prefixes.
	 *
	 * @returns Whether a built LOD grew `sphere`, so culling must run again.
	 */
	finish(): boolean {
		const radius = this.sphere.radius;
		for (const batch of this.batches) {
			const { mesh, tones } = batch;
			mesh.visible = mesh.count > 0;
			if (!mesh.visible) continue;
			if (batch.builtKey !== this.keys[batch.lod]) this.build(batch);
			if (batch.first >= batch.end) continue;
			uploadInstances(mesh.instanceMatrix, batch.first, batch.end);
			uploadInstances(tones, batch.first, batch.end);
			batch.first = Infinity;
			batch.end = 0;
		}
		return this.sphere.radius > radius;
	}

	/** Releases geometry, instance buffers and shading; repeated calls are harmless. */
	dispose(): void {
		this.release();
		this.shading.dispose();
	}

	private build(batch: Batch): void {
		if (!this.source) return;
		const { opaque, glass } = this.kind.grammar.build(this.source, {
			lod: batch.lod,
			params: this.params
		});
		const { geometry } = batch.mesh;
		writeFacade(geometry, opaque, glass);
		box.setFromArray(opaque.positions).union(glazing.setFromArray(glass.positions));
		this.sphere.union(box.getBoundingSphere(bounds));
		batch.builtKey = this.keys[batch.lod];
		this.builds++;
	}

	/** Replaces the conservative sphere only when the underlying volume changes. */
	private resetBounds(prototype: Envelope): void {
		const { min, max } = reliefBounds(prototype.volume);
		box.set(new Vector3(...min), new Vector3(...max)).getBoundingSphere(this.sphere);
	}

	private allocate(capacity: number): void {
		this.release();
		this.batches = LODS.map((lod) => {
			const placements = new Int32Array(capacity);
			const tones = new InstancedBufferAttribute(new Float32Array(capacity), 1);
			const material =
				lod === 2 ? (this.shading.distant ?? this.shading.opaque) : this.shading.opaque;
			const mesh = new InstancedMesh(new BufferGeometry(), material, capacity);
			mesh.geometry.setAttribute(INSTANCE_TONE, tones);
			mesh.frustumCulled = mesh.castShadow = false;
			mesh.receiveShadow = true;
			mesh.count = 0;
			mesh.visible = false;
			this.group.add(mesh);
			return { lod, mesh, placements, tones, first: Infinity, end: 0 };
		});
	}

	private release(): void {
		for (const { mesh } of this.batches) {
			mesh.removeFromParent();
			mesh.geometry.dispose();
			mesh.dispose();
		}
		this.batches = [];
		this.transforms = EMPTY_TRANSFORMS;
	}
}

/** Reserves headroom once a buffer has to grow, so placing buildings one by one stays cheap. */
export function grownCapacity(available: number, needed: number): number {
	return Math.max(needed, Math.ceil(available * GROWTH));
}

/** Keeps a range no render has consumed yet, so slots skipped by `place()` are never lost. */
function uploadInstances(attribute: InstancedBufferAttribute, first: number, end: number): void {
	const pending = attribute.updateRanges[0];
	const start = Math.min(first * attribute.itemSize, pending?.start ?? Infinity);
	const stop = Math.max(end * attribute.itemSize, pending ? pending.start + pending.count : 0);
	upload(attribute, stop - start, start);
}
