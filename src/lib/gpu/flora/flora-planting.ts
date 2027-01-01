/** GPU resources of one Flora root. Plans change buffers; season, look and wind change uniforms (A8). */

import { Group, type Scene, type WebGPURenderer } from 'three/webgpu';
import type { Flora } from '../../sim/flora/flora.ts';
import { type WindField, windField } from '../../sim/flora/physics/wind-field.ts';
import type { ShadowReceiver } from '../shadow-receiver.ts';
import type { FloraStyle } from './flora-style.ts';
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

const TURBULENCE = 0.76;

/** Draws and physics of one Flora root, independent of all other roots. */
export class FloraPlanting {
	private readonly group = new Group();
	private readonly uniforms: FloraUniforms;
	/** Hosts come before the blossoms that sit on them. */
	private readonly layers: readonly FloraLayer[];
	private wind?: WindField;
	private windKey = '';

	/** Creates empty draws. `isWebGpu` selects compute physics for hanging strands. */
	constructor(
		private readonly flora: Flora,
		shadowReceiver: ShadowReceiver,
		isWebGpu: boolean
	) {
		this.group.name = 'flora';
		this.uniforms = new FloraUniforms(shadowReceiver);
		this.layers = createLayers({ group: this.group, uniforms: this.uniforms, isWebGpu });
	}

	/** Structure cadence: uploads the changed plan layers and attaches the draws to the stage. */
	sync(stage: Scene): void {
		// Identities, not revisions: a replaced root starts counting again.
		const { plan } = this.flora;
		for (const layer of this.layers) layer.sync(plan);
		stage.add(this.group);
	}

	/** Frame cadence: advances physics and applies season, look and wind. */
	step(renderer: WebGPURenderer, seconds: number, style: FloraStyle): void {
		const { flora, layers } = this;
		this.group.visible = style.visible;
		if (!style.visible) return;
		const wind = this.currentWind(style.wind, flora.windDir);
		const look = {
			style: style.style,
			abstraction: style.abstraction,
			showWater: style.showWater,
			dayOfYear: style.dayOfYear ?? flora.dayOfYear,
			years: style.years ?? flora.years,
			wind
		};
		this.uniforms.update(look);
		for (const layer of layers) {
			layer.step?.(renderer, seconds, wind);
			layer.track?.(look);
		}
	}

	/** Releases all resources and leaves the stage. Repeated calls are harmless. */
	dispose(): void {
		for (const layer of this.layers) layer.dispose();
		this.uniforms.dispose();
		this.group.removeFromParent();
	}

	/** Reuses the wind until an input changes. */
	private currentWind(strength: number, windDir: number): WindField {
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
