/** Mounts one planting per Flora root of a scene and releases it with its root. */

import { type Camera, type Scene, WebGPUBackend, type WebGPURenderer } from 'three/webgpu';
import type { CityScene } from '../../sim/city-scene.ts';
import { Flora } from '../../sim/flora/flora.ts';
import { sceneRoots } from '../../sim/scene-query.ts';
import type { ShadowReceiver } from '../shadow-receiver.ts';
import { FloraPlanting } from './flora-planting.ts';
import { FloraControls } from './flora-style.ts';

/** Longest simulated frame in seconds, so a stalled tab does not whip the plants. */
const LONGEST_FRAME = 1 / 20;

/** Renderer parts that all flora materials share. */
interface FloraOverlayOptions {
	readonly shadowReceiver: ShadowReceiver;
}

/** Manages all flora draws and their physics for one watched CityScene. */
export class FloraOverlay {
	/** Live A8 controls of all roots, retained across scenes and rebuilds. */
	readonly style = new FloraControls();
	private readonly shadowReceiver: ShadowReceiver;
	private readonly plantings = new Map<Flora, FloraPlanting>();
	private lastTime?: number;

	/** Stores the shared shadow lookup. GPU resources wait for the first Flora root. */
	constructor({ shadowReceiver }: FloraOverlayOptions) {
		this.shadowReceiver = shadowReceiver;
	}

	/**
	 * Reads the plans of all Flora roots when the scene is dirty. Each layer compares its own
	 * part of the plan, so an edit uploads only what it changed, and a new season uploads nothing.
	 */
	sync(renderer: WebGPURenderer, stage: Scene, scene: CityScene): void {
		const roots = new Set(sceneRoots(scene, Flora));
		for (const flora of this.plantings.keys()) {
			if (!roots.has(flora)) this.release(flora);
		}
		const isWebGpu = renderer.backend instanceof WebGPUBackend;
		for (const flora of roots) {
			const planting =
				this.plantings.get(flora) ?? new FloraPlanting(flora, this.shadowReceiver, isWebGpu);
			this.plantings.set(flora, planting);
			planting.sync(stage);
		}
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
		for (const planting of this.plantings.values()) planting.step(renderer, seconds, this.style);
	}

	/** Releases all flora resources. Repeated calls are harmless. */
	dispose(): void {
		for (const flora of this.plantings.keys()) this.release(flora);
	}

	private release(flora: Flora): void {
		this.plantings.get(flora)?.dispose();
		this.plantings.delete(flora);
	}
}
