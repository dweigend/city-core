/**
 * Instanced draw of one `EnvelopeSet`: one draw per (prototype × LOD), camera-driven frustum
 * culling and distance tiers (A7: the camera only picks draws, nothing flows back to the CPU).
 */

import { type Camera, Group, type Scene, type Sphere } from 'three/webgpu';
import type { Envelope } from '../sim/envelope/envelope.ts';
import type { EnvelopeSet } from '../sim/envelope/envelope-set.ts';
import { EnvelopeBuckets } from './envelope-set-buckets.ts';
import { PrototypeDraw } from './envelope-set-prototype.ts';
import { BoxShadowBatch } from './envelope-set-shadow.ts';
import type { EnvelopeStyle } from './envelope-style.ts';
import { facadeKind } from './facade-draw.ts';
import type { FacadeShadingContext } from './facades/facade-shading.ts';

/**
 * Structure cadence (`sync`) resolves prototypes and placements; frame cadence (`track`)
 * re-culls only when the camera, LOD thresholds or the layout changed and uploads prefixes.
 */
export class EnvelopeSetDraw {
	private readonly group = new Group();
	private draws = new Map<Envelope, PrototypeDraw>();
	private readonly boxes = new BoxShadowBatch(this.group);
	private buckets?: EnvelopeBuckets;
	private readonly counts = new Map<string, number>();
	private needsBuild = false;
	private disposed = false;

	/** Attaches an empty draw to the stage. */
	constructor(
		stage: Scene,
		private readonly context?: FacadeShadingContext
	) {
		stage.add(this.group);
	}

	/**
	 * Scene cadence: reconciles prototypes, params, placements and shadow proxies; an unchanged
	 * set keeps its layout. Returns whether the shadow proxies changed.
	 *
	 * @throws RangeError before any draw changes for an unknown facade or a placed rule prototype.
	 */
	sync(set: EnvelopeSet): boolean {
		// The set replaces transforms for any change of placements, bounds or prototype binding.
		const changed = set.transforms !== this.buckets?.transforms;
		if (changed) {
			this.counts.clear();
			for (const { prototype } of set.placements) {
				this.counts.set(prototype, (this.counts.get(prototype) ?? 0) + 1);
			}
		}
		checkPrototypes(set, this.counts);
		if (changed) this.reconcile(set);
		for (const [prototype, draw] of this.draws) {
			const count = this.counts.get(prototype.name) ?? 0;
			if (draw.sync(prototype, set.resolvedParams(prototype), count)) this.needsBuild = true;
		}
		if (changed) this.layout(set);
		return changed;
	}

	/** Tracks live uniforms and LOD tiers. Returns true when the active shadow casters changed. */
	track(camera: Camera, style: Readonly<EnvelopeStyle>): boolean {
		this.group.visible = style.visible && style.parts;
		if (!this.group.visible) return false;
		for (const draw of this.draws.values()) draw.track(style.overrides, style.palette);
		const buckets = this.buckets;
		if (!buckets) return false;
		if (buckets.changed(camera, style.lod)) {
			for (const draw of this.draws.values()) draw.begin(buckets.transforms);
			buckets.place(camera);
		} else if (!this.needsBuild) return false;
		let grown = false;
		let shadowsChanged = false;
		for (const draw of this.draws.values()) {
			const radius = draw.sphere.radius;
			shadowsChanged = draw.finish() || shadowsChanged;
			grown ||= draw.sphere.radius > radius;
		}
		this.needsBuild = false;
		if (grown) buckets.refresh();
		return shadowsChanged;
	}

	/** Releases every draw, proxy and material once and detaches the group. */
	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		for (const draw of this.draws.values()) draw.dispose();
		this.draws.clear();
		this.buckets = undefined;
		this.boxes.dispose();
		this.group.removeFromParent();
	}

	/** World culling sphere of placement `index`: its prototype's sphere placed, or empty. */
	cullingSphere(index: number, target: Sphere): Sphere {
		return this.buckets?.cullingSphere(index, target) ?? target.makeEmpty();
	}

	/** Reuses matching draws only after every prototype has passed validation. */
	private reconcile(set: EnvelopeSet): void {
		const active = new Map<Envelope, PrototypeDraw>();
		for (const prototype of set.prototypes) {
			const draw = this.draws.get(prototype);
			const reusable = draw && draw.facade === prototype.facade;
			const { group, context } = this;
			active.set(prototype, reusable ? draw : new PrototypeDraw(group, prototype.facade, context));
		}
		for (const [prototype, draw] of this.draws) if (active.get(prototype) !== draw) draw.dispose();
		this.draws = active;
	}

	/** Rebinds placements to draws and forces a re-cull on the next frame. */
	private layout(set: EnvelopeSet): void {
		const named = new Map([...this.draws].map(([prototype, draw]) => [prototype.name, draw]));
		this.buckets = new EnvelopeBuckets(set, named);
		for (const { lodShadow } of this.draws.values()) if (lodShadow) lodShadow.placements.length = 0;
		this.boxes.sync(set, this.buckets);
	}
}

/** Every facade must name a known grammar. Rule parts are not instanced, so rules need a facade. */
function checkPrototypes(set: EnvelopeSet, counts: ReadonlyMap<string, number>): void {
	for (const { name, facade, rules } of set.prototypes) {
		facadeKind(facade);
		if (facade === undefined && counts.has(name) && Object.keys(rules).length > 0)
			throw new RangeError(
				`Placed prototype '${name}' has rules, which an EnvelopeSet cannot draw`
			);
	}
}
