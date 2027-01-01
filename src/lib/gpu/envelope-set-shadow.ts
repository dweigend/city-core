/** Owns EnvelopeSet shadow batches and tracks dirty ranges for instanced facade draws. */

import {
	BoxGeometry,
	type Group,
	type InstancedBufferAttribute,
	InstancedMesh,
	Matrix4,
	MeshBasicNodeMaterial
} from 'three/webgpu';
import { volumeBounds } from '../sim/envelope/envelope-placement.ts';
import type { EnvelopeSet } from '../sim/envelope/envelope-set.ts';
import type { FacadeLod } from '../sim/grammars/index.ts';
import type { EnvelopeBuckets } from './envelope-set-buckets.ts';
import { upload } from './facades/facade-stream.ts';

/** The sun shadow camera sees this layer in addition to the ordinary view layer. */
export const SHADOW_CASTER_LAYER = 1;

/** One retained batch. Geometry and instance data become dirty independently. */
export interface FacadeBatch {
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

/** Reserves headroom when a full instance buffer grows. */
export function grownCapacity(available: number, needed: number): number {
	return Math.max(needed, Math.ceil(available * 1.5));
}

const scratch = new Matrix4();
const world = new Matrix4();

/** One cheap batch for all placements using the default box proxy (A8 structure). */
export class BoxShadowBatch {
	private readonly geometry = new BoxGeometry();
	private readonly material = new MeshBasicNodeMaterial();
	private mesh?: InstancedMesh;
	private disposed = false;

	/** Keeps the proxy inside the same visibility group as the facade draws. */
	constructor(private readonly group: Group) {}

	/** Updates the box prefix and records the placement indices of detailed shadow batches. */
	sync(set: EnvelopeSet, buckets: EnvelopeBuckets): void {
		const count = set.placements.length;
		const available = this.mesh?.instanceMatrix.count ?? 0;
		const mesh =
			this.mesh && available >= count ? this.mesh : this.allocate(grownCapacity(available, count));
		const bounds = new Map(set.prototypes.map((child) => [child.name, volumeBounds(child.volume)]));
		let slot = 0;
		for (const [i, placement] of set.placements.entries()) {
			const draw = buckets.slots[i];
			const box = bounds.get(placement.prototype);
			if (!draw || !box) continue;
			if (draw.lodShadow) {
				draw.lodShadow.placements.push(i);
				continue;
			}
			const { min, max } = box;
			const local = scratch.makeScale(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
			local.setPosition((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
			mesh.setMatrixAt(slot++, local.premultiply(world.fromArray(buckets.transforms, i * 16)));
		}
		mesh.count = slot;
		mesh.visible = slot > 0 || count === 0;
		mesh.instanceMatrix.needsUpdate = true;
		mesh.computeBoundingBox();
		mesh.computeBoundingSphere();
	}

	/** Idempotently releases the retained buffer and its owned geometry and material. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.mesh?.removeFromParent();
		this.mesh?.dispose();
		this.mesh = undefined;
		this.geometry.dispose();
		this.material.dispose();
	}

	private allocate(count: number): InstancedMesh {
		this.mesh?.removeFromParent();
		this.mesh?.dispose();
		const mesh = new InstancedMesh(this.geometry, this.material, Math.max(1, count));
		mesh.layers.set(SHADOW_CASTER_LAYER);
		mesh.castShadow = true;
		this.group.add(mesh);
		this.mesh = mesh;
		return mesh;
	}
}

/** Shares the color batch's coarsest geometry and casts for every placement outside LOD 0. */
export class LodShadowBatch {
	/** Indices of this prototype, rebound when the EnvelopeSet layout changes. */
	readonly placements: number[] = [];
	private readonly mesh: InstancedMesh;
	private readonly heroes = new Set<number>();
	private transforms?: Float32Array;
	private disposed = false;

	/** The proxy borrows the coarsest batch's geometry and material. */
	constructor(group: Group, detail: InstancedMesh, capacity: number) {
		const mesh = new InstancedMesh(detail.geometry, detail.material, capacity);
		mesh.layers.set(SHADOW_CASTER_LAYER);
		mesh.castShadow = true;
		mesh.frustumCulled = false;
		mesh.count = 0;
		mesh.visible = false;
		group.add(mesh);
		this.mesh = mesh;
	}

	/**
	 * Refreshes the complement when LOD-0 membership or transforms change (A8).
	 * The caller builds and bounds the shared geometry before calling `finish`.
	 */
	place(transforms: Float32Array, heroes: Int32Array, count: number): boolean {
		if (transforms === this.transforms && this.sameHeroes(heroes, count)) return false;
		this.transforms = transforms;
		this.heroes.clear();
		for (let i = 0; i < count; i++) this.heroes.add(heroes[i]);
		const { mesh } = this;
		const matrices = mesh.instanceMatrix.array;
		mesh.count = 0;
		for (const index of this.placements) {
			if (this.heroes.has(index)) continue;
			const start = index * 16;
			matrices.set(transforms.subarray(start, start + 16), mesh.count++ * 16);
		}
		mesh.visible = mesh.count > 0;
		upload(mesh.instanceMatrix, mesh.count * 16);
		return true;
	}

	/** Number of placements needing the shared coarse geometry this frame. */
	get count(): number {
		return this.mesh.count;
	}

	/** Updates world bounds after a proxy layout or shape change. */
	finish(): void {
		this.mesh.computeBoundingBox();
	}

	/** Idempotently releases the instance buffer. The visible batch owns the geometry. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.mesh.removeFromParent();
		this.mesh.dispose();
	}

	private sameHeroes(indices: Int32Array, count: number): boolean {
		if (this.heroes.size !== count) return false;
		for (let i = 0; i < count; i++) if (!this.heroes.has(indices[i])) return false;
		return true;
	}
}

/** Uploads the modified slots and resets the dirty interval for the next layout. */
export function finishInstances(batch: FacadeBatch): void {
	const { mesh, tones, first, end } = batch;
	if (first >= end) return;
	uploadInstances(mesh.instanceMatrix, first, end);
	uploadInstances(tones, first, end);
	batch.first = Infinity;
	batch.end = 0;
}

/** Keeps a range no render has consumed yet, so slots skipped by `place()` are never lost. */
function uploadInstances(attribute: InstancedBufferAttribute, first: number, end: number): void {
	const pending = attribute.updateRanges[0];
	const start = Math.min(first * attribute.itemSize, pending?.start ?? Infinity);
	const stop = Math.max(end * attribute.itemSize, pending ? pending.start + pending.count : 0);
	upload(attribute, stop - start, start);
}
