/** Camera-dependent LOD buckets over a fixed EnvelopeSet layout. No GPU resources or readback. */

import { type Camera, Frustum, Matrix4, Sphere } from 'three/webgpu';
import type { EnvelopeSet } from '../sim/envelope/envelope-set.ts';
import { type EnvelopeLodStyle, lodDefaults } from './envelope-lod.ts';
import type { PrototypeDraw } from './envelope-set-prototype.ts';

/** Retains world spheres and ranking scratch space until placements change. */
export class EnvelopeBuckets {
	/** Identity changes when the set replaces its placement snapshot. */
	readonly transforms: Float32Array;
	/** Resolved prototype per placement, absent for missing children. */
	readonly slots: readonly (PrototypeDraw | undefined)[];
	private readonly tones: Float32Array;
	private readonly spheres: Float32Array;
	private readonly distances: Float64Array;
	private readonly close: number[] = [];
	private readonly nearest = (a: number, b: number) => this.distances[a] - this.distances[b];
	private readonly sphere = new Sphere();
	private readonly view = new Matrix4();
	private readonly last = new Matrix4();
	private readonly frustum = new Frustum();
	private readonly lod = { ...lodDefaults };
	private dirty = true;

	/** Resolves placement names and caches the transformed prototype bounds. */
	constructor(set: EnvelopeSet, named: ReadonlyMap<string, PrototypeDraw>) {
		this.transforms = set.transforms;
		this.slots = set.placements.map(({ prototype }) => named.get(prototype));
		this.tones = Float32Array.from(set.placements, ({ tone }) => tone ?? -1);
		this.spheres = new Float32Array(this.slots.length * 4);
		this.distances = new Float64Array(this.slots.length);
		this.refresh();
	}

	/** Reprojects the bounds after a build grows the local sphere of a prototype. */
	refresh(): void {
		const world = new Matrix4();
		for (let i = 0; i < this.slots.length; i++) {
			const draw = this.slots[i];
			if (!draw) continue;
			this.sphere.copy(draw.sphere).applyMatrix4(world.fromArray(this.transforms, i * 16));
			this.sphere.center.toArray(this.spheres, i * 4);
			this.spheres[i * 4 + 3] = this.sphere.radius;
		}
		this.dirty = true;
	}

	/** Copies a cached world sphere, or an empty sphere for an unresolved placement. */
	cullingSphere(index: number, target: Sphere): Sphere {
		if (!this.slots[index]) return target.makeEmpty();
		target.center.fromArray(this.spheres, index * 4);
		target.radius = this.spheres[index * 4 + 3];
		return target;
	}

	/** Updates the frustum only when a new frame needs bucketing. */
	changed(camera: Camera, lod: Readonly<EnvelopeLodStyle>): boolean {
		camera.updateMatrixWorld();
		this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
		const { enabled, near, mid, budget } = this.lod;
		const same =
			enabled === lod.enabled && near === lod.near && mid === lod.mid && budget === lod.budget;
		if (!this.dirty && same && this.view.equals(this.last)) return false;
		this.dirty = false;
		this.lod.enabled = lod.enabled;
		this.lod.near = lod.near;
		this.lod.mid = lod.mid;
		this.lod.budget = lod.budget;
		this.last.copy(this.view);
		this.frustum.setFromProjectionMatrix(this.view, camera.coordinateSystem);
		return true;
	}

	/** Far houses bypass ranking. Only a contested relief budget requires a distance sort. */
	place(camera: Camera): void {
		const { enabled, mid, budget } = this.lod;
		const midSq = mid * mid;
		let count = 0;
		for (let i = 0; i < this.slots.length; i++) {
			const draw = this.slots[i];
			if (!draw || !this.frustum.intersectsSphere(this.cullingSphere(i, this.sphere))) continue;
			const distanceSq = camera.position.distanceToSquared(this.sphere.center);
			if (enabled && budget && distanceSq < midSq) {
				this.distances[i] = distanceSq;
				this.close[count++] = i;
			} else {
				draw.place(enabled ? 2 : 0, i, this.tones[i]);
			}
		}
		this.placeClose(count);
	}

	private placeClose(count: number): void {
		const { budget, near } = this.lod;
		const nearSq = near * near;
		if (count > budget) {
			this.close.length = count;
			this.close.sort(this.nearest);
		}
		for (let rank = 0; rank < count; rank++) {
			const i = this.close[rank];
			const tier = this.distances[i] < nearSq ? 0 : 1;
			this.slots[i]?.place(rank < budget ? tier : 2, i, this.tones[i]);
		}
	}
}
