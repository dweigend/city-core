// Owns the three.js scene and updates its instance buffers from CityScene changes.

import * as THREE from 'three/webgpu';
import type { ChangeListener } from '../sim/city-node.ts';
import type { CityScene } from '../sim/city-scene.ts';
import { rng } from '../sim/seeded-random.ts';
import {
	buildBoxes,
	buildGround,
	buildLights,
	type Disposable,
	finishInstances,
	defaults as stageDefaults,
	writeInstance
} from './renderer-stage.ts';

export interface CityRendererOptions {
	readonly canvas?: HTMLCanvasElement;
	readonly container?: HTMLElement;
	readonly antialias?: boolean;
	readonly pixelRatio?: number;
}

export interface RenderStats {
	drawCalls: number;
	frameMs: number;
}

export const defaults = {
	maxPixelRatio: 2,
	canvasWidth: 800,
	canvasHeight: 600,
	exposure: 1.05,
	fogNear: 70,
	fogFar: 180,
	blocks: {
		capacity: 64,
		initialCount: 5,
		perStep: 2,
		growthSteps: 12,
		growthPerStep: 0.05,
		spacing: 1.55,
		rotationSpread: 0.5,
		center: { footprint: 1.6, footprintSpread: 0.7, height: 2.4, heightSpread: 2.2 },
		outer: { footprint: 0.75, footprintSpread: 0.85, height: 0.7, heightSpread: 2.6 }
	}
} as const;

const GOLDEN_ANGLE = 2.399963229728653;

export class CityRenderer {
	readonly renderer: THREE.WebGPURenderer;
	readonly threeScene: THREE.Scene;
	readonly domElement: HTMLCanvasElement;
	readonly stats: RenderStats = { drawCalls: 0, frameMs: 0 };

	private readonly blocks = buildBoxes(defaults.blocks.capacity);
	private readonly disposables: Disposable[] = [];
	private readonly transform = new THREE.Object3D();
	private ownedContainer?: HTMLElement;
	private disposal?: Promise<void>;
	private watched: CityScene | null = null;
	private dirty = true;
	private readonly markDirty: ChangeListener = () => {
		this.dirty = true;
	};

	constructor(options: CityRendererOptions = {}) {
		this.renderer = this.configureRenderer(options);
		this.domElement = this.renderer.domElement;
		this.mountCanvas(options);
		this.threeScene = this.buildScene();
	}

	async init(): Promise<void> {
		await this.renderer.init();
	}

	get backend(): 'webgpu' | 'webgl2' | null {
		if (!this.renderer.initialized || this.disposal) return null;
		return this.renderer.backend instanceof THREE.WebGPUBackend ? 'webgpu' : 'webgl2';
	}

	setSize(width: number, height: number): void {
		this.renderer.setSize(Math.max(1, Math.floor(width)), Math.max(1, Math.floor(height)));
	}

	render(scene: CityScene, camera: THREE.Camera): void {
		const start = performance.now();
		this.syncScene(scene);
		this.renderer.info.reset();
		this.renderer.render(this.threeScene, camera);
		this.stats.drawCalls = this.renderer.info.render.drawCalls;
		this.stats.frameMs = performance.now() - start;
	}

	dispose(): Promise<void> {
		if (this.disposal) return this.disposal;
		this.watched?.removeEventListener('change', this.markDirty);
		this.blocks.dispose();
		for (const item of this.disposables) item.dispose();
		this.disposables.length = 0;
		if (this.domElement.parentElement === this.ownedContainer) this.domElement.remove();
		this.disposal = this.renderer.dispose().catch((error: unknown) => {
			// Three.js rethrows a failed init from dispose().
			if (this.renderer.initialized) throw error;
		});
		return this.disposal;
	}

	private configureRenderer(options: CityRendererOptions): THREE.WebGPURenderer {
		const renderer = new THREE.WebGPURenderer({
			canvas: options.canvas,
			antialias: options.antialias ?? true
		});
		renderer.setPixelRatio(
			options.pixelRatio ?? Math.min(window.devicePixelRatio || 1, defaults.maxPixelRatio)
		);
		renderer.shadowMap.enabled = true;
		renderer.shadowMap.type = THREE.PCFShadowMap;
		renderer.toneMapping = THREE.ACESFilmicToneMapping;
		renderer.toneMappingExposure = defaults.exposure;
		return renderer;
	}

	private mountCanvas({ canvas, container }: CityRendererOptions): void {
		this.domElement.style.display = 'block';
		if (!container) return;
		if (!canvas) {
			container.appendChild(this.domElement);
			this.ownedContainer = container;
		}
		this.setSize(
			container.clientWidth || defaults.canvasWidth,
			container.clientHeight || defaults.canvasHeight
		);
	}

	private buildScene(): THREE.Scene {
		const scene = new THREE.Scene();
		const background = stageDefaults.background;
		scene.background = new THREE.Color(background);
		scene.fog = new THREE.Fog(background, defaults.fogNear, defaults.fogFar);
		const ground = buildGround();
		scene.add(buildLights(), ground.group, this.blocks);
		this.disposables.push(...ground.disposables, this.blocks.geometry, this.blocks.material);
		return scene;
	}

	private syncScene(scene: CityScene): void {
		if (scene !== this.watched) {
			this.watched?.removeEventListener('change', this.markDirty);
			scene.addEventListener('change', this.markDirty);
			this.watched = scene;
			this.dirty = true;
		}
		// Change events keep static instance buffers off the per-frame path.
		if (!this.dirty) return;
		this.syncBlocks(scene);
		this.dirty = false;
	}

	private syncBlocks(scene: CityScene): void {
		const { capacity, initialCount, perStep, growthSteps, growthPerStep, spacing } =
			defaults.blocks;
		// Placeholder blocks illustrate the clock until the scene has its own children.
		const count =
			scene.children.length > 0 ? 0 : Math.min(capacity, initialCount + scene.step * perStep);
		const nextRandom = rng(scene.seed);
		const angleOffset = nextRandom() * Math.PI * 2;
		const growth = 1 + Math.min(scene.step, growthSteps) * growthPerStep;

		for (let i = 0; i < count; i++) {
			const radius = spacing * Math.sqrt(i);
			const angle = angleOffset + i * GOLDEN_ANGLE;
			const size = blockSize(i === 0, nextRandom);
			const height = size.height * growth;
			this.transform.position.set(Math.cos(angle) * radius, height / 2, Math.sin(angle) * radius);
			this.transform.rotation.set(0, (nextRandom() - 0.5) * defaults.blocks.rotationSpread, 0);
			this.transform.scale.set(size.width, height, size.depth);
			writeInstance(this.blocks, i, this.transform, nextRandom);
		}
		finishInstances(this.blocks, count);
	}
}

function blockSize(isCenter: boolean, nextRandom: () => number) {
	const size = isCenter ? defaults.blocks.center : defaults.blocks.outer;
	return {
		width: size.footprint + nextRandom() * size.footprintSpread,
		depth: size.footprint + nextRandom() * size.footprintSpread,
		height: size.height + nextRandom() * size.heightSpread
	};
}
