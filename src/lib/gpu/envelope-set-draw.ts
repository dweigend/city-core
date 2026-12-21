/**
 * Instanced draw of one `EnvelopeSet`: one draw per (prototype × LOD), camera-driven frustum
 * culling and distance tiers (A7: the camera only picks draws, nothing flows back to the CPU).
 */

import {
	BoxGeometry,
	type Camera,
	Group,
	InstancedMesh,
	Matrix4,
	MeshBasicNodeMaterial,
	type Scene,
	type Sphere
} from 'three/webgpu';
import type { Envelope } from '../sim/envelope/envelope.ts';
import { volumeBounds } from '../sim/envelope/envelope-placement.ts';
import type { EnvelopeSet } from '../sim/envelope/envelope-set.ts';
import { EnvelopeBuckets } from './envelope-set-buckets.ts';
import { grownCapacity, PrototypeDraw } from './envelope-set-prototype.ts';
import type { EnvelopeStyle } from './envelope-style.ts';
import { facadeKind } from './facade-draw.ts';

/** Layer of shadow-only casters; the renderer's sun shadow camera enables it, views do not. */
export const SHADOW_CASTER_LAYER = 1;

const scratch = new Matrix4();
const world = new Matrix4();

/**
 * Structure cadence (`sync`) resolves prototypes and placements; frame cadence (`track`)
 * re-culls only when the camera, LOD thresholds or the layout changed and uploads prefixes.
 */
export class EnvelopeSetDraw {
	private readonly group = new Group();
	private draws = new Map<Envelope, PrototypeDraw>();
	private readonly proxyGeometry = new BoxGeometry();
	private readonly proxyMaterial = new MeshBasicNodeMaterial();
	private proxies: InstancedMesh | null = null;
	private buckets?: EnvelopeBuckets;
	private readonly counts = new Map<string, number>();
	private needsBuild = false;
	private disposed = false;

	/** Attaches an empty draw to the stage. */
	constructor(stage: Scene) {
		stage.add(this.group);
	}

	/**
	 * Scene cadence: reconciles prototypes, params, placements and shadow proxies; an unchanged
	 * set keeps its layout. Returns whether the shadow proxies changed.
	 *
	 * @throws RangeError before any draw changes for a missing or unknown placed facade.
	 */
	sync(set: EnvelopeSet): boolean {
		// The set replaces transforms for any change of placements, bounds or prototype binding.
		const changed = set.transforms !== this.buckets?.transforms;
		if (changed) {
			this.counts.clear();
			for (const { prototype } of set.placements) {
				this.counts.set(prototype, (this.counts.get(prototype) ?? 0) + 1);
			}
			checkFacades(set, this.counts);
			this.reconcile(set);
		}
		for (const [prototype, draw] of this.draws) {
			const count = this.counts.get(prototype.name) ?? 0;
			if (draw.sync(prototype, set.resolvedParams(prototype), count)) this.needsBuild = true;
		}
		if (changed) this.layout(set);
		return changed;
	}

	/** Frame cadence: live uniforms every frame, culling and LOD tiers on camera changes. */
	track(camera: Camera, style: Readonly<EnvelopeStyle>): void {
		this.group.visible = style.visible && style.parts;
		if (!this.group.visible) return;
		for (const draw of this.draws.values()) draw.track(style.overrides);
		const buckets = this.buckets;
		if (!buckets) return;
		if (buckets.changed(camera, style.lod)) {
			for (const draw of this.draws.values()) draw.begin(buckets.transforms);
			buckets.place(camera);
		} else if (!this.needsBuild) return;
		let grown = false;
		for (const draw of this.draws.values()) grown = draw.finish() || grown;
		this.needsBuild = false;
		if (grown) buckets.refresh();
	}

	/** Releases every draw, proxy and material once and detaches the group. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		for (const draw of this.draws.values()) draw.dispose();
		this.draws.clear();
		this.buckets = undefined;
		this.proxies?.dispose();
		this.proxyGeometry.dispose();
		this.proxyMaterial.dispose();
		this.group.removeFromParent();
	}

	/** World culling sphere of placement `index`: its prototype's sphere placed, or empty. */
	cullingSphere(index: number, target: Sphere): Sphere {
		return this.buckets?.cullingSphere(index, target) ?? target.makeEmpty();
	}

	/** Reuses matching draws only after every facade has passed validation. */
	private reconcile(set: EnvelopeSet): void {
		const active = new Map<Envelope, PrototypeDraw>();
		for (const prototype of set.prototypes) {
			const draw = this.draws.get(prototype);
			if (draw && draw.facade === prototype.facade) active.set(prototype, draw);
			else if (prototype.facade)
				active.set(prototype, new PrototypeDraw(this.group, prototype.facade));
		}
		for (const [prototype, draw] of this.draws) if (active.get(prototype) !== draw) draw.dispose();
		this.draws = active;
	}

	/** Rebinds placements to draws and forces a re-cull on the next frame. */
	private layout(set: EnvelopeSet): void {
		const named = new Map([...this.draws].map(([prototype, draw]) => [prototype.name, draw]));
		this.buckets = new EnvelopeBuckets(set, named);
		this.writeProxies(set, this.buckets);
	}

	/** One shadow-only box per placement: the sun pass draws a single cheap batch. */
	private writeProxies(set: EnvelopeSet, buckets: EnvelopeBuckets): void {
		const count = set.placements.length;
		const available = this.proxies?.instanceMatrix.count ?? 0;
		if (!this.proxies || available < count) this.allocateProxies(grownCapacity(available, count));
		const proxies = this.proxies as InstancedMesh;
		const bounds = new Map(set.prototypes.map((child) => [child.name, volumeBounds(child.volume)]));
		let slot = 0;
		for (const [i, placement] of set.placements.entries()) {
			const box = bounds.get(placement.prototype);
			if (!box || !buckets.slots[i]) continue;
			const { min, max } = box;
			const local = scratch.makeScale(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
			local.setPosition((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
			proxies.setMatrixAt(slot++, local.premultiply(world.fromArray(buckets.transforms, i * 16)));
		}
		proxies.count = slot;
		proxies.instanceMatrix.needsUpdate = true;
		proxies.computeBoundingBox();
		proxies.computeBoundingSphere();
	}

	private allocateProxies(count: number): void {
		this.proxies?.removeFromParent();
		this.proxies?.dispose();
		this.proxies = new InstancedMesh(this.proxyGeometry, this.proxyMaterial, Math.max(1, count));
		this.proxies.layers.set(SHADOW_CASTER_LAYER);
		this.proxies.castShadow = true;
		this.group.add(this.proxies);
	}
}

/** Placed prototypes need a facade and every facade must name a known grammar. */
function checkFacades(set: EnvelopeSet, counts: ReadonlyMap<string, number>): void {
	for (const { name, facade } of set.prototypes) {
		if (facade !== undefined) facadeKind(facade);
		else if (counts.has(name)) throw new RangeError(`Placed prototype '${name}' has no facade`);
	}
}
