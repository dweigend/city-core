/** Draws the Flora root of a scene. Plans change buffers; season, look and wind change uniforms (A8). */

import { type Camera, Group, type Scene, WebGPUBackend, type WebGPURenderer } from 'three/webgpu';
import type { CityScene } from '../../sim/city-scene.ts';
import { Flora } from '../../sim/flora/flora.ts';
import { type WindField, windField } from '../../sim/flora/physics/wind-field.ts';
import type { ShadowReceiver } from '../shadow-receiver.ts';
import { FloraControls } from './flora-style.ts';
import { FloraUniforms } from './flora-uniforms.ts';
import { BlossomLayer } from './layers/blossom/blossom-layer.ts';
import { ClimbingLayer } from './layers/climbing/climbing-layer.ts';
import { DeckLayer } from './layers/deck/deck-layer.ts';
import type { FloraContext, FloraLayer } from './layers/flora-layer.ts';
import { HangingLayer } from './layers/hanging/hanging-layer.ts';
import { HardwareLayer } from './layers/hardware/hardware-layer.ts';
import { PioneerLayer } from './layers/pioneer/pioneer-layer.ts';
import { TreeLayer } from './layers/tree/tree-layer.ts';
import { WaterLayer } from './layers/water/water-layer.ts';

/** Longest simulated frame in seconds, so a stalled tab does not whip the plants. */
const LONGEST_FRAME = 1 / 20;
const TURBULENCE = 0.76;

/** Renderer parts that all flora materials share. */
interface FloraOverlayOptions {
	readonly shadowReceiver: ShadowReceiver;
}

/** GPU resources of one Flora root. */
interface Planting {
	readonly flora: Flora;
	readonly group: Group;
	readonly uniforms: FloraUniforms;
	/** Hosts come before the blossoms that sit on them. */
	readonly layers: readonly FloraLayer[];
}

/** Manages all flora draws and their physics for one watched CityScene. */
export class FloraOverlay {
	/** Live A8 controls, retained across scenes and rebuilds. */
	readonly style = new FloraControls();
	private readonly shadowReceiver: ShadowReceiver;
	private planting?: Planting;
	private wind?: WindField;
	private windKey = '';
	private lastTime?: number;

	/** Stores the shared shadow lookup. GPU resources wait for the first Flora root. */
	constructor({ shadowReceiver }: FloraOverlayOptions) {
		this.shadowReceiver = shadowReceiver;
	}

	/**
	 * Reads the plan of the direct Flora root when the scene is dirty. Each layer compares its own
	 * part of the plan, so an edit uploads only what it changed, and a new season uploads nothing.
	 */
	sync(renderer: WebGPURenderer, stage: Scene, scene: CityScene): void {
		const flora = scene.children.find((child): child is Flora => child instanceof Flora);
		if (flora !== this.planting?.flora) this.clear();
		if (!flora) return;
		this.planting ??= this.plant(flora, renderer.backend instanceof WebGPUBackend);
		const { group, layers } = this.planting;
		// Identities, not revisions: a replaced root starts counting again.
		const { plan } = flora;
		for (const layer of layers) layer.sync(plan);
		stage.add(group);
	}

	/**
	 * Advances physics and applies season, look and wind. A hidden overlay costs nothing.
	 *
	 * @param _camera - Part of the overlay contract. All plants are drawn for every view so far.
	 */
	step(renderer: WebGPURenderer, _camera: Camera): void {
		const now = performance.now() / 1000;
		const seconds = Math.min(LONGEST_FRAME, now - (this.lastTime ?? now));
		this.lastTime = now;
		if (!this.planting) return;
		const { flora, group, uniforms, layers } = this.planting;
		const { style } = this;
		group.visible = style.visible;
		if (!style.visible) return;
		const wind = this.currentWind(flora.windDir);
		const look = {
			style: style.style,
			abstraction: style.abstraction,
			showWater: style.showWater,
			dayOfYear: style.dayOfYear ?? flora.dayOfYear,
			years: style.years ?? flora.years,
			wind
		};
		uniforms.update(look);
		for (const layer of layers) {
			layer.step?.(renderer, seconds, wind);
			layer.track?.(look);
		}
	}

	/** Releases all flora resources. Repeated calls are harmless. */
	dispose(): void {
		this.clear();
	}

	private plant(flora: Flora, isWebGpu: boolean): Planting {
		const group = new Group();
		group.name = 'flora';
		const uniforms = new FloraUniforms(this.shadowReceiver);
		return { flora, group, uniforms, layers: createLayers({ group, uniforms, isWebGpu }) };
	}

	private clear(): void {
		if (!this.planting) return;
		const { group, uniforms, layers } = this.planting;
		for (const layer of layers) layer.dispose();
		uniforms.dispose();
		group.removeFromParent();
		this.planting = undefined;
	}

	/** Reuses the wind until an input changes. */
	private currentWind(windDir: number): WindField {
		const strength = this.style.wind;
		const key = `${strength}:${windDir}`;
		if (!this.wind || key !== this.windKey) {
			this.wind = windField({ strength, windDir, turbulence: TURBULENCE });
			this.windKey = key;
		}
		return this.wind;
	}
}

function createLayers(context: FloraContext): FloraLayer[] {
	const hanging = new HangingLayer(context);
	const climbing = new ClimbingLayer(context);
	const deck = new DeckLayer(context);
	const tree = new TreeLayer(context);
	const hosts = {
		hanging: hanging.rows,
		climbing: climbing.rows,
		deck: deck.rows,
		tree: tree.rows
	};
	return [
		hanging,
		climbing,
		deck,
		tree,
		new PioneerLayer(context),
		new BlossomLayer(context, hosts),
		new WaterLayer(context),
		new HardwareLayer(context)
	];
}
