/**
 * Owns the Skyways TriangleBatch draws, partial per-child buffer updates, and uniform load sync.
 * A8 cadence: uniform/load edits upload zero vertex buffers; editing child n updates only slot n.
 */

import { uniformArray } from 'three/tsl';
import type { MeshStandardNodeMaterial, Scene } from 'three/webgpu';
import type { CityScene } from '../sim/city-scene.ts';
import type { Port } from '../sim/ports.ts';
import { findNearest } from '../sim/scene-query.ts';
import type { SkywayLayerPlan, SkywayPlan } from '../sim/skyways/skyway-plan.ts';
import { Skyways } from '../sim/skyways/skyways.ts';
import { maxLoadSlots, skywayIndicatorMaterial, skywayMaterial } from './skyway-material.ts';
import { skywayCoreSolid, skywayLayerSolid } from './skyway-solids.ts';
import { SkywaysUniforms } from './skyway-style.ts';
import { SolidDraw } from './solid-draw.ts';
import { portSolid } from './unit-solids.ts';

/** Manages skyway deck, core-marker, and port draws for one watched CityScene. */
export class SkywayOverlay {
	/** Live A8 uniforms and draw switches, retained across scenes and rebuilds. */
	readonly style = new SkywaysUniforms();
	private readonly loadValues = new Array<number>(maxLoadSlots).fill(-1);
	private readonly loadNode = uniformArray<'float'>(this.loadValues, 'float');
	private readonly loadSlots = new Map<string, number>();
	private deckMat?: MeshStandardNodeMaterial;
	private indicatorMat?: MeshStandardNodeMaterial;
	private decks?: SolidDraw;
	private cores?: SolidDraw;
	private ports?: SolidDraw;
	private source?: CityScene;
	private lastPlan?: SkywayPlan;
	private lastLayers: readonly SkywayLayerPlan[] = [];
	private lastPorts?: readonly Port[];

	/** Reads the first Skyways root snapshot when the scene is dirty and syncs changed slots only. */
	sync(stage: Scene, scene: CityScene): void {
		if (this.source && this.source !== scene) this.clearDraws();
		this.source = scene;
		const root = findNearest(scene, Skyways);
		if (!root) {
			this.clearDraws();
			return;
		}
		const plan = root.plan;
		// Identities, not revisions: a replaced root starts counting again.
		const geoChanged = plan.layers !== this.lastPlan?.layers;
		if (geoChanged) this.syncGeometry(stage, plan);
		if (geoChanged || plan.loads !== this.lastPlan?.loads) this.syncLoads(plan);
		this.lastPlan = plan;
	}

	/** Applies live visibility switches without modifying or uploading any GPU buffers (A8). */
	track(): void {
		const shown = this.style.visible;
		this.decks?.show(shown && this.style.opacity > 0);
		this.cores?.show(shown && this.style.cores);
		this.ports?.show(shown && this.style.ports);
	}

	/** Releases all Skyways geometries, materials, and scene attachments idempotently. */
	dispose(): void {
		this.source = undefined;
		this.clearDraws();
		this.deckMat?.dispose();
		this.deckMat = undefined;
		this.indicatorMat?.dispose();
		this.indicatorMat = undefined;
	}

	private clearDraws(): void {
		this.lastPlan = undefined;
		this.lastLayers = [];
		this.lastPorts = undefined;
		this.loadSlots.clear();
		this.loadValues.fill(-1);
		this.decks?.dispose();
		this.cores?.dispose();
		this.ports?.dispose();
		this.decks = this.cores = this.ports = undefined;
	}

	private syncGeometry(stage: Scene, plan: SkywayPlan): void {
		const { layers } = plan;
		this.assignLoadSlots(layers);
		const sameCount = layers.length === this.lastLayers.length && Boolean(this.decks);
		if (sameCount && this.decks && this.cores) {
			const changed = layers.flatMap((layer, i) => (layer === this.lastLayers[i] ? [] : [i]));
			this.decks.replace(
				new Map(changed.map((i) => [i, skywayLayerSolid(layers[i], i, this.loadSlots)]))
			);
			this.cores.replace(new Map(changed.map((i) => [i, skywayCoreSolid(layers[i].cores)])));
		} else {
			this.rebuildLayers(stage, layers);
		}
		this.syncPorts(stage, plan.ports);
		this.lastLayers = layers;
	}

	private rebuildLayers(stage: Scene, layers: readonly SkywayLayerPlan[]): void {
		this.decks?.dispose();
		this.cores?.dispose();
		this.decks = this.cores = undefined;
		if (!layers.length) return;
		this.deckMat ??= skywayMaterial(this.style, this.loadNode);
		this.indicatorMat ??= skywayIndicatorMaterial(this.style);
		this.decks = new SolidDraw(
			stage,
			layers.map((layer, i) => skywayLayerSolid(layer, i, this.loadSlots)),
			this.deckMat
		);
		this.cores = new SolidDraw(
			stage,
			layers.map((layer) => skywayCoreSolid(layer.cores)),
			this.indicatorMat
		);
	}

	private syncPorts(stage: Scene, ports: readonly Port[]): void {
		if (ports === this.lastPorts && this.ports) return;
		this.ports?.dispose();
		this.ports = undefined;
		this.lastPorts = ports;
		if (!ports.length) return;
		this.indicatorMat ??= skywayIndicatorMaterial(this.style);
		this.ports = new SolidDraw(stage, ports.map(portSolid), this.indicatorMat);
	}

	private assignLoadSlots(layers: readonly SkywayLayerPlan[]): void {
		const active = collectActiveKeys(layers);
		for (const key of this.loadSlots.keys()) {
			if (!active.has(key)) this.loadSlots.delete(key);
		}
		const used = new Set(this.loadSlots.values());
		let nextSlot = 1;
		for (const key of active) {
			if (this.loadSlots.has(key)) continue;
			nextSlot = findFreeSlot(used, nextSlot);
			if (nextSlot >= maxLoadSlots) break;
			this.loadSlots.set(key, nextSlot);
			used.add(nextSlot);
		}
	}

	private syncLoads(plan: SkywayPlan): void {
		this.loadValues.fill(-1);
		for (const [key, slot] of this.loadSlots) {
			const load = plan.loads.get(key);
			if (load) this.loadValues[slot] = load.capacity > 0 ? load.used / load.capacity : 0;
		}
	}
}

function collectActiveKeys(layers: readonly SkywayLayerPlan[]): Set<string> {
	const active = new Set<string>();
	for (const layer of layers) {
		for (const run of layer.runs) active.add(run.key);
		for (const pad of layer.pads) active.add(pad.key);
	}
	return active;
}

function findFreeSlot(used: ReadonlySet<number>, start: number): number {
	let slot = start;
	while (used.has(slot) && slot < maxLoadSlots) slot++;
	return slot;
}
