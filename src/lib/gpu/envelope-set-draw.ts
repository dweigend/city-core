/**
 * Instanced draw of one `EnvelopeSet`: one draw per (prototype × LOD), camera-driven frustum
 * culling and distance tiers (A7: the camera only picks draws, nothing flows back to the CPU).
 */

import {
	BoxGeometry,
	type Camera,
	Frustum,
	Group,
	InstancedMesh,
	Matrix4,
	MeshBasicNodeMaterial,
	type Scene,
	Sphere
} from 'three/webgpu';
import type { Envelope } from '../sim/envelope/envelope.ts';
import { volumeBounds } from '../sim/envelope/envelope-placement.ts';
import type { EnvelopeSet } from '../sim/envelope/envelope-set.ts';
import type { FacadeLod } from '../sim/grammars/index.ts';
import type { EnvelopeLodStyle } from './envelope-lod.ts';
import { PrototypeDraw } from './envelope-set-prototype.ts';
import type { EnvelopeStyle } from './envelope-style.ts';
import { facadeKind } from './facade-draw.ts';

/** Layer of shadow-only casters; the renderer's sun shadow camera enables it, views do not. */
export const SHADOW_CASTER_LAYER = 1;

const scratch = new Matrix4();
const world = new Matrix4();
const sphere = new Sphere();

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
	private slots: readonly (PrototypeDraw | null)[] = [];
	private tones = new Float32Array(0);
	private transforms: Float32Array = new Float32Array(0);
	private order = new Uint32Array(0);
	private distances = new Float32Array(0);
	private readonly view = new Matrix4();
	private readonly last = new Matrix4();
	private readonly frustum = new Frustum();
	private lastLod = '';
	private disposed = false;

	/** Attaches an empty draw to the stage. */
	constructor(stage: Scene) {
		stage.add(this.group);
	}

	/**
	 * Scene cadence: reconciles prototypes, params, placements and shadow proxies; an unchanged
	 * set keeps its layout. Throws `RangeError` before any draw changes when a placed prototype
	 * has no `facade` or a `facade` is unknown.
	 */
	sync(set: EnvelopeSet): void {
		const counts = new Map<string, number>();
		for (const { prototype } of set.placements)
			counts.set(prototype, (counts.get(prototype) ?? 0) + 1);
		checkFacades(set, counts);
		const active = new Map<Envelope, PrototypeDraw>();
		for (const prototype of set.prototypes) {
			const draw = this.draws.get(prototype);
			if (draw && draw.facade === prototype.facade) active.set(prototype, draw);
			else if (prototype.facade)
				active.set(prototype, new PrototypeDraw(this.group, prototype.facade));
		}
		for (const [prototype, draw] of this.draws) if (active.get(prototype) !== draw) draw.dispose();
		this.draws = active;
		let changed = set.transforms !== this.transforms;
		for (const [prototype, draw] of active) {
			const count = counts.get(prototype.name) ?? 0;
			changed = draw.sync(prototype, set.resolvedParams(prototype), count) || changed;
		}
		if (changed) this.layout(set);
	}

	/** Frame cadence: live uniforms every frame, culling and LOD tiers on camera changes. */
	track(camera: Camera, style: Readonly<EnvelopeStyle>): void {
		this.group.visible = style.visible && style.parts;
		for (const draw of this.draws.values()) draw.track(style.overrides);
		camera.updateMatrixWorld();
		this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
		const lod = lodKey(style.lod);
		if (lod === this.lastLod && this.view.equals(this.last)) return;
		this.lastLod = lod;
		this.last.copy(this.view);
		this.frustum.setFromProjectionMatrix(this.view, camera.coordinateSystem);
		const visible = this.cull(camera);
		for (const draw of this.draws.values()) draw.begin();
		for (let rank = 0; rank < visible; rank++) {
			const i = this.order[rank];
			const lodTier = tier(style.lod, rank, this.distances[i]);
			this.slots[i]?.place(lodTier, this.transforms, i, this.tones[i]);
		}
		let grown = false;
		for (const draw of this.draws.values()) grown = draw.finish() || grown;
		if (grown) this.lastLod = ''; // A build outgrew the relief bounds: re-cull next frame.
	}

	/** Releases every draw, proxy and material once and detaches the group. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		for (const draw of this.draws.values()) draw.dispose();
		this.draws.clear();
		this.proxies?.dispose();
		this.proxyGeometry.dispose();
		this.proxyMaterial.dispose();
		this.group.removeFromParent();
	}

	/** World culling sphere of placement `index`: its prototype's sphere placed, or empty. */
	cullingSphere(index: number, target: Sphere): Sphere {
		const local = this.slots[index]?.sphere;
		if (!local) return target.makeEmpty();
		return target.copy(local).applyMatrix4(world.fromArray(this.transforms, index * 16));
	}

	/** Rebinds placements to draws and forces a re-cull on the next frame. */
	private layout(set: EnvelopeSet): void {
		const named = new Map([...this.draws].map(([prototype, draw]) => [prototype.name, draw]));
		this.slots = set.placements.map((placement) => named.get(placement.prototype) ?? null);
		this.tones = Float32Array.from(set.placements, (placement) => placement.tone ?? -1);
		this.transforms = set.transforms;
		this.order = new Uint32Array(this.slots.length);
		this.distances = new Float32Array(this.slots.length);
		this.writeProxies(set);
		this.lastLod = '';
	}

	/** Writes visible placement indices into `order`, nearest first; returns their count. */
	private cull(camera: Camera): number {
		let visible = 0;
		for (let i = 0; i < this.slots.length; i++) {
			if (!this.slots[i] || !this.frustum.intersectsSphere(this.cullingSphere(i, sphere))) continue;
			this.distances[i] = camera.position.distanceTo(sphere.center);
			this.order[visible++] = i;
		}
		this.order.subarray(0, visible).sort((a, b) => this.distances[a] - this.distances[b]);
		return visible;
	}

	/** One shadow-only box per placement: the sun pass draws a single cheap batch. */
	private writeProxies(set: EnvelopeSet): void {
		const count = set.placements.length;
		if (!this.proxies || this.proxies.instanceMatrix.count < count) this.allocateProxies(count);
		const proxies = this.proxies as InstancedMesh;
		const bounds = new Map(set.prototypes.map((child) => [child.name, volumeBounds(child.volume)]));
		let slot = 0;
		for (const [i, placement] of set.placements.entries()) {
			const box = bounds.get(placement.prototype);
			if (!box || !this.slots[i]) continue;
			const { min, max } = box;
			const local = scratch.makeScale(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
			local.setPosition((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
			proxies.setMatrixAt(slot++, local.premultiply(world.fromArray(this.transforms, i * 16)));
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

/** LOD 0/1 for the nearest `budget` houses inside `near`/`mid`, flat cells beyond. */
function tier(lod: Readonly<EnvelopeLodStyle>, rank: number, distance: number): FacadeLod {
	if (!lod.enabled) return 0;
	if (rank >= lod.budget || distance >= lod.mid) return 2;
	return distance < lod.near ? 0 : 1;
}

/** Placed prototypes need a facade and every facade must name a known grammar. */
function checkFacades(set: EnvelopeSet, counts: ReadonlyMap<string, number>): void {
	for (const { name, facade } of set.prototypes) {
		if (facade !== undefined) facadeKind(facade);
		else if (counts.has(name)) throw new RangeError(`Placed prototype '${name}' has no facade`);
	}
}

function lodKey(lod: Readonly<EnvelopeLodStyle>): string {
	return `${lod.enabled}/${lod.near}/${lod.mid}/${lod.budget}`;
}
