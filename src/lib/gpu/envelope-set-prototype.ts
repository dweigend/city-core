/** One `EnvelopeSet` prototype: facade or volume shading plus lazily built instanced LOD draws. */

import * as THREE from 'three/webgpu';
import type { Envelope } from '../sim/envelope/envelope.ts';
import { reliefBounds } from '../sim/envelope/envelope-placement.ts';
import type { EnvelopeAttributes, Scope } from '../sim/envelope/envelope-scope.ts';
import type { Palette } from '../sim/envelope/grammar-rules.ts';
import { facadeGeometryKey } from '../sim/grammars/facade/facade-geometry-key.ts';
import type { FacadeLod } from '../sim/grammars/index.ts';
import {
	type FacadeBatch,
	finishInstances,
	grownCapacity,
	LodShadowBatch
} from './envelope-set-shadow.ts';
import { type FacadeKind, facadeKind } from './facade-draw.ts';
import type { EnvelopeOverrides } from './facades/facade-overrides.ts';
import {
	type FacadeShading,
	type FacadeShadingContext,
	INSTANCE_TONE
} from './facades/facade-shading.ts';
import { writeFacade } from './facades/facade-stream.ts';

const EMPTY_TRANSFORMS = new Float32Array(0);
const LODS: readonly FacadeLod[] = [0, 1, 2];
const box = new THREE.Box3();
const glazing = new THREE.Box3();
const bounds = new THREE.Sphere();

/**
 * Instanced draws of one prototype, one per LOD of its kind. Structure changes only outdate geometry keys;
 * a LOD is rebuilt when instances first need it, so far tiers never pay for near relief.
 */
export class PrototypeDraw {
	/** Local culling sphere: the relief bounds of the volume, grown to every built LOD. */
	readonly sphere = new THREE.Sphere();
	private readonly kind: FacadeKind;
	private readonly lods: readonly FacadeLod[];
	private readonly shading: FacadeShading;
	private batches: FacadeBatch[] = [];
	private transforms: Float32Array = EMPTY_TRANSFORMS;
	private source?: Envelope;
	private roots?: readonly Scope[];
	private params?: EnvelopeAttributes;
	/** Wanted geometry key per LOD. */
	private keys: readonly string[] = [];
	private builds = 0;
	/** Shadow-only draw for the placements without a detailed caster. */
	lodShadow?: LodShadowBatch;

	/**
	 * Creates the shading; no draws yet. Without a `facade` the prototype is its bare volume.
	 *
	 * @throws RangeError for an unknown `facade`.
	 */
	constructor(
		private readonly group: THREE.Group,
		readonly facade: string | undefined,
		context?: FacadeShadingContext
	) {
		this.kind = facadeKind(facade);
		this.lods = this.kind.lods ?? LODS;
		this.shading = this.kind.createShading(true, context);
	}

	/** Number of LOD geometry builds so far; uniform-cadence changes leave it unchanged. */
	get buildCount(): number {
		return this.builds;
	}

	/**
	 * Scene cadence: applies resolved params and reserves capacity for the current placement count.
	 *
	 * @returns Whether any color or caster geometry needs rebuilding with a still camera.
	 */
	sync(prototype: Envelope, params: EnvelopeAttributes, capacity: number): boolean {
		const effective = this.kind.instancedParams?.(params) ?? params;
		this.shading.setValues(effective, prototype.seed);
		this.shading.setSurfaces(prototype.surfaces);
		const resized = prototype.roots !== this.roots;
		const keys = this.lods.map((lod) =>
			facadeGeometryKey(this.kind.grammar, prototype.seed, effective, lod, prototype)
		);
		const structural = resized || keys.some((key, lod) => key !== this.keys[lod]);
		this.source = prototype;
		this.roots = prototype.roots;
		this.keys = keys;
		this.params = effective;
		if (resized) {
			const { min, max } = reliefBounds(prototype.volume);
			box.set(new THREE.Vector3(...min), new THREE.Vector3(...max)).getBoundingSphere(this.sphere);
			for (const batch of this.batches) batch.builtKey = undefined;
		}
		const available = this.batches[0]?.tones.count ?? 0;
		const grow = capacity > available;
		if (grow) this.allocate(grownCapacity(available, capacity));
		return structural || grow;
	}

	/** Frame cadence: live uniforms, renderer overrides and renderer finishes only. */
	track(overrides: Readonly<EnvelopeOverrides>, palette: Palette): void {
		this.shading.track(overrides, palette);
	}

	/** Empties every LOD before a new camera layout. */
	begin(transforms: Float32Array): void {
		if (this.transforms !== transforms) {
			this.transforms = transforms;
			for (const batch of this.batches) batch.placements.fill(-1);
		}
		for (const batch of this.batches) batch.mesh.count = 0;
	}

	/** Appends one placement to the draw of `lod`, or to the coarsest; `tone < 0` is neutral. */
	place(lod: FacadeLod, index: number, tone: number): void {
		const batch = this.batches[Math.min(lod, this.batches.length - 1)];
		const slot = batch.mesh.count++;
		if (batch.placements[slot] === index) return;
		batch.placements[slot] = index;
		batch.first = Math.min(batch.first, slot);
		batch.end = Math.max(batch.end, slot + 1);
		const matrices = batch.mesh.instanceMatrix.array;
		for (let i = 0; i < 16; i++) matrices[slot * 16 + i] = this.transforms[index * 16 + i];
		batch.tones.array[slot] = tone;
	}

	/** Builds stale geometry, uploads instance prefixes and reports shadow changes. */
	finish(): boolean {
		const proxy = this.lodShadow;
		if (!proxy) {
			for (const batch of this.batches) this.finishBatch(batch);
			return false;
		}
		const [detail] = this.batches;
		const coarsest = this.batches[this.batches.length - 1];
		// Without a coarser LOD the proxy casts for every placement, whatever the camera sees.
		const heroes = detail.mesh.castShadow ? detail.mesh.count : 0;
		const moved = proxy.place(this.transforms, detail.placements, heroes);
		let shadowsChanged = moved;
		for (const batch of this.batches) {
			const shadowUsesGeometry = batch === coarsest && proxy.count > 0;
			const rebuilt = this.finishBatch(batch, shadowUsesGeometry);
			if (batch.mesh.castShadow && batch.mesh.visible && (moved || rebuilt))
				batch.mesh.computeBoundingBox();
			shadowsChanged ||= rebuilt && (batch.mesh.castShadow || shadowUsesGeometry);
		}
		if (proxy.count > 0 && shadowsChanged) proxy.finish();
		return shadowsChanged;
	}

	/** Releases geometry, instance buffers and shading; repeated calls are harmless. */
	dispose(): void {
		this.release();
		this.shading.dispose();
	}
	private finishBatch(batch: FacadeBatch, shadowUsesGeometry = false): boolean {
		const { mesh, lod } = batch;
		mesh.visible = mesh.count > 0;
		if (!mesh.visible && !shadowUsesGeometry) return false;
		const stale = batch.builtKey !== this.keys[lod];
		if (stale) this.build(batch);
		finishInstances(batch);
		return stale;
	}
	private build(batch: FacadeBatch): void {
		if (!this.source) return;
		const { opaque, glass } = this.kind.grammar.build(this.source, {
			lod: batch.lod,
			params: this.params
		});
		const { geometry } = batch.mesh;
		writeFacade(geometry, opaque, glass);
		box.setFromArray(opaque.positions).union(glazing.setFromArray(glass.positions));
		this.sphere.union(box.getBoundingSphere(bounds));
		if (this.lodShadow) geometry.boundingBox = box.clone();
		batch.builtKey = this.keys[batch.lod];
		this.builds++;
	}

	private allocate(capacity: number): void {
		this.release();
		this.batches = this.lods.map((lod) => {
			const placements = new Int32Array(capacity);
			const tones = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
			const material =
				lod === 2 ? (this.shading.distant ?? this.shading.opaque) : this.shading.opaque;
			const mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), material, capacity);
			mesh.geometry.setAttribute(INSTANCE_TONE, tones);
			mesh.frustumCulled = false;
			const isDetail = lod === 0 && this.lods.length > 1;
			mesh.castShadow = isDetail && this.kind.shadowProxy === 'coarsest';
			mesh.receiveShadow = true;
			mesh.count = 0;
			mesh.visible = false;
			this.group.add(mesh);
			return { lod, mesh, placements, tones, first: Infinity, end: 0 };
		});
		if (this.kind.shadowProxy !== 'coarsest') return;
		const { mesh } = this.batches[this.batches.length - 1];
		this.lodShadow = new LodShadowBatch(this.group, mesh, capacity);
	}
	private release(): void {
		this.lodShadow?.dispose();
		this.lodShadow = undefined;
		for (const { mesh } of this.batches) {
			mesh.removeFromParent();
			mesh.geometry.dispose();
			mesh.dispose();
		}
		this.batches = [];
		this.transforms = EMPTY_TRANSFORMS;
	}
}
