/** Owns per-Envelope and per-EnvelopeSet draws and shared materials. Live controls are A8. */

import * as THREE from 'three/webgpu';
import { Buildings } from '../sim/buildings/buildings.ts';
import type { CityNode } from '../sim/city-node.ts';
import type { CityScene } from '../sim/city-scene.ts';
import { Envelope } from '../sim/envelope/envelope.ts';
import { EnvelopeSet } from '../sim/envelope/envelope-set.ts';
import { sceneNodes } from '../sim/scene-query.ts';
import { EnvelopeDraw, type OverlayMaterials } from './envelope-draw.ts';
import { MASS_COLOR } from './envelope-mass-finish.ts';
import { EnvelopeSetDraw } from './envelope-set-draw.ts';
import { EnvelopeUniforms } from './envelope-style.ts';
import type { AnalyticField } from './envelope-style-options.ts';
import { createPaletteMaterials } from './envelope-surfaces.ts';
import { FacadeDraw } from './facade-draw.ts';
import { AnalyticHero } from './facades/analytic/index.ts';
import { createBrutalistFinish } from './facades/brutalist-finish.ts';
import type { FacadeShadingContext } from './facades/facade-shading.ts';

/**
 * Synchronizes the Envelope subtree and the derived Envelopes of `Buildings`. Nodes with a `facade`
 * draw through their grammar. Each `EnvelopeSet` instances its prototype children instead of
 * drawing them in place.
 */
export class EnvelopeOverlay {
	readonly style = new EnvelopeUniforms();
	private readonly draws = new Map<Envelope, EnvelopeDraw | FacadeDraw>();
	private readonly sets = new Map<EnvelopeSet, EnvelopeSetDraw>();
	private materials: OverlayMaterials | null = null;
	private source: CityScene | null = null;
	private castersVisible = false;
	private readonly context: FacadeShadingContext;
	private finish: THREE.DataArrayTexture | null = null;
	private readonly analytic = new AnalyticHero(() => this.sharedFinish());
	/** Drawn Envelopes in scene order, which `draws` loses when a node moves. */
	private envelopes: readonly Envelope[] = [];
	private stage: THREE.Scene | null = null;
	private hero: Envelope | null = null;
	private heroField: AnalyticField | null = null;

	/** Shares renderer resources with both individual and instanced facade materials. */
	constructor(context: FacadeShadingContext) {
		this.context = { ...context, brutalistFinish: () => this.sharedFinish() };
	}

	/** Reconciles ownership and reports changed shadow casters, including nested groups. */
	sync(stage: THREE.Scene, scene: CityScene): boolean {
		let changed = this.source !== scene;
		if (changed) this.clearDraws();
		this.source = scene;
		this.stage = stage;
		const active = new Set([...sceneNodes(scene)].flatMap(drawnNodes));
		this.envelopes = [...active].filter((node) => node instanceof Envelope);
		changed ||= this.draws.size + this.sets.size !== active.size;
		prune(this.draws, active);
		prune(this.sets, active);
		for (const node of active) {
			if (node instanceof EnvelopeSet) changed = this.setDrawFor(stage, node).sync(node) || changed;
			if (node instanceof Envelope) changed = this.syncEnvelope(stage, node) || changed;
		}
		return changed;
	}

	/**
	 * Applies A8 switches, overrides and camera LOD tiers; never rebuilds on overrides. Reports
	 * changed shadow casters.
	 */
	track(camera: THREE.Camera): boolean {
		const hero = this.analytic.track(this.stage, this.envelopes, this.style, camera);
		this.style.analyticFallback = this.analytic.fallback;
		let changed = false;
		for (const [node, draw] of this.draws) {
			if (draw instanceof FacadeDraw) draw.track(this.style, node === hero);
			else changed = draw.track(node, this.style) || changed;
		}
		const visible = this.style.visible && this.style.parts;
		const field = hero ? this.style.analyticField : null;
		changed ||= this.castersVisible !== visible || hero !== this.hero || field !== this.heroField;
		this.hero = hero;
		this.heroField = field;
		for (const draw of this.sets.values()) changed = draw.track(camera, this.style) || changed;
		this.castersVisible = visible;
		return changed;
	}

	/** Fills the analytic pass before the main pass. Without an analytic building it does nothing. */
	prepare(renderer: THREE.WebGPURenderer, camera: THREE.Camera): void {
		this.analytic.render(renderer, camera);
	}

	/** Idempotently releases all draws and shared materials. */
	dispose(): void {
		this.analytic.dispose();
		this.stage = null;
		this.hero = null;
		this.heroField = null;
		this.clearDraws();
		this.source = null;
		for (const material of Object.values(this.materials ?? {})) material.dispose();
		this.materials = null;
		this.finish?.dispose();
		this.finish = null;
	}

	/** Creates the immutable finish array on first use; every Brutalist material samples it. */
	private sharedFinish(): THREE.DataArrayTexture {
		this.finish ??= createBrutalistFinish();
		return this.finish;
	}

	private syncEnvelope(stage: THREE.Scene, node: Envelope): boolean {
		const draw = this.drawFor(stage, node);
		if (draw instanceof FacadeDraw) return draw.sync(node);
		draw.sync(node, this.style);
		return true;
	}

	private setDrawFor(stage: THREE.Scene, node: EnvelopeSet): EnvelopeSetDraw {
		let draw = this.sets.get(node);
		if (!draw) {
			draw = new EnvelopeSetDraw(stage, this.context);
			this.sets.set(node, draw);
		}
		return draw;
	}

	/**
	 * Keeps a draw while its kind matches; a changed `facade` builds the replacement first, so an
	 * unknown name throws `RangeError` and leaves the current draw in place.
	 */
	private drawFor(stage: THREE.Scene, node: Envelope): EnvelopeDraw | FacadeDraw {
		const draw = this.draws.get(node);
		if (draw && (draw instanceof FacadeDraw ? draw.facade : undefined) === node.facade) return draw;
		this.materials ??= this.createMaterials();
		const next = node.facade
			? new FacadeDraw(stage, node.facade, this.materials, this.context)
			: new EnvelopeDraw(stage, this.materials, this.context.shadowReceiver);
		draw?.dispose();
		this.draws.set(node, next);
		return next;
	}

	private clearDraws(): void {
		for (const draw of [...this.draws.values(), ...this.sets.values()]) draw.dispose();
		this.draws.clear();
		this.sets.clear();
		this.envelopes = [];
	}

	private createMaterials(): OverlayMaterials {
		const { shadowReceiver } = this.context;
		const mass = new THREE.MeshStandardNodeMaterial({
			color: MASS_COLOR,
			roughness: 0.9,
			flatShading: true
		});
		mass.receivedShadowPositionNode = shadowReceiver.sheetPositionNode();
		return {
			mass,
			...createPaletteMaterials(this.style.paletteSlots, shadowReceiver),
			glassEdge: new THREE.LineBasicNodeMaterial({
				color: 0xffffff,
				transparent: true,
				opacity: 0.55
			}),
			wire: new THREE.LineBasicNodeMaterial({ color: 0x1f2a33 }),
			axis: new THREE.LineBasicNodeMaterial({ vertexColors: true })
		};
	}
}

/** What a node draws: itself, the houses that it derives, or nothing. */
function drawnNodes(node: CityNode): readonly (Envelope | EnvelopeSet)[] {
	if (node instanceof Buildings) return node.envelopes;
	return node instanceof EnvelopeSet || node instanceof Envelope ? [node] : [];
}

/** Disposes and forgets the draws of nodes that left the scene. */
function prune<Node, Draw extends { dispose(): void }>(
	draws: Map<Node, Draw>,
	active: ReadonlySet<unknown>
): void {
	for (const [node, draw] of draws) {
		if (active.has(node)) continue;
		draw.dispose();
		draws.delete(node);
	}
}
