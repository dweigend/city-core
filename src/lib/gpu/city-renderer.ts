/** Owns the three.js scene and updates its instance buffers from CityScene changes. */

import * as THREE from 'three/webgpu';
import type { ChangeListener } from '../sim/city-node.ts';
import type { CityScene } from '../sim/city-scene.ts';
import { findSceneTerrain } from '../sim/terrain/terrain.ts';
import { GridOverlay } from './grid-overlay.ts';
import {
	buildBoxes,
	buildGround,
	buildLights,
	type Disposable,
	defaults as stageDefaults,
	syncBlocks
} from './renderer-stage.ts';
import { TerrainStyle } from './terrain-tiles.ts';

export interface CityRendererOptions {
	/** Caller-owned canvas. If omitted, the renderer creates one. */
	readonly canvas?: HTMLCanvasElement;
	/** Initial sizing reference and mount target for a created canvas. */
	readonly container?: HTMLElement;
	/** Enables multisampling at construction. Defaults to true. */
	readonly antialias?: boolean;
	/** Device pixels per CSS pixel. Automatic selection is capped at two. */
	readonly pixelRatio?: number;
}

export interface RenderStats {
	/** Draw calls submitted in the last frame. */
	readonly drawCalls: number;
	/** CPU milliseconds spent synchronizing and submitting the frame, excluding GPU completion. */
	readonly frameMs: number;
}

/** Pixel ratio cap, fallback CSS pixels, exposure multiplier and fog distances in meters. */
export const defaults = {
	maxPixelRatio: 2,
	canvasWidth: 800,
	canvasHeight: 600,
	exposure: 1.05,
	fogNear: 70,
	fogFar: 180,
	blocks: stageDefaults.layout
} as const;

/** Owns the three.js backend, stage resources and one scene subscription. */
export class CityRenderer {
	readonly renderer: THREE.WebGPURenderer;
	readonly threeScene: THREE.Scene;
	readonly domElement: HTMLCanvasElement;

	private readonly terrain = new TerrainStyle();
	/** A8 live appearance controls, retained when switching scenes. */
	readonly terrainStyle: Pick<TerrainStyle, 'contours' | 'wireframe'> = this.terrain;

	private readonly grid = new GridOverlay();
	private readonly ground = buildGround();
	private terrainTiles?: ReturnType<TerrainStyle['attach']>;
	private lastFrame: RenderStats = Object.freeze({ drawCalls: 0, frameMs: 0 });
	private readonly blocks = buildBoxes(defaults.blocks.capacity);
	private readonly disposables: Disposable[] = [];
	private ownedContainer?: HTMLElement;
	private disposal?: Promise<void>;
	private watched: CityScene | null = null;
	private dirty = true;
	private readonly markDirty: ChangeListener = () => {
		this.dirty = true;
	};

	/** Allocates the stage and mounts a generated canvas when given a container. */
	constructor(options: CityRendererOptions = {}) {
		this.renderer = this.configureRenderer(options);
		this.domElement = this.renderer.domElement;
		this.mountCanvas(options);
		this.threeScene = this.buildScene();
	}

	/** Immutable snapshot, initially zero until the first render. */
	get stats(): Readonly<RenderStats> {
		return this.lastFrame;
	}

	/** Null before initialization and from the start of disposal. */
	get backend(): 'webgpu' | 'webgl2' | null {
		if (!this.renderer.initialized || this.disposal) return null;
		return this.renderer.backend instanceof THREE.WebGPUBackend ? 'webgpu' : 'webgl2';
	}

	/** Initializes WebGPU or its WebGL2 fallback before the first render. */
	async init(): Promise<void> {
		await this.renderer.init();
	}

	/** Resizes the drawing surface in CSS pixels, clamped to at least one per axis. */
	setSize(width: number, height: number): void {
		this.renderer.setSize(Math.max(1, Math.floor(width)), Math.max(1, Math.floor(height)));
	}

	/** Uses the live camera each frame. A8 instance uploads follow scene changes only. */
	render(scene: CityScene, camera: THREE.Camera): void {
		const start = performance.now();
		this.syncScene(scene);
		this.renderer.info.reset();
		this.renderer.render(this.threeScene, camera);
		this.lastFrame = Object.freeze({
			drawCalls: this.renderer.info.render.drawCalls,
			frameMs: performance.now() - start
		});
	}

	/** Idempotently releases listeners, shadows, buffers, backend and the mounted canvas. */
	dispose(): Promise<void> {
		if (this.disposal) return this.disposal;
		this.watched?.removeEventListener('change', this.markDirty);
		this.watched = null;
		this.grid.dispose();
		this.terrainTiles?.dispose();
		this.terrainTiles = undefined;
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
		this.renderer.setSize(
			container.clientWidth || defaults.canvasWidth,
			container.clientHeight || defaults.canvasHeight
		);
	}

	private buildScene(): THREE.Scene {
		const scene = new THREE.Scene();
		const background = stageDefaults.background;
		scene.background = new THREE.Color(background);
		scene.fog = new THREE.Fog(background, defaults.fogNear, defaults.fogFar);
		const lights = buildLights();
		const ground = this.ground;
		scene.add(lights.group, ground.group, this.blocks);
		this.disposables.push(
			...lights.disposables,
			...ground.disposables,
			this.blocks.geometry,
			this.blocks.material
		);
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
		const surface = findSceneTerrain(scene)?.currentSurface();
		if (surface !== this.terrainTiles?.surface) {
			if (!surface || !this.terrainTiles?.update(surface)) {
				this.terrainTiles?.dispose();
				this.terrainTiles = surface ? this.terrain.attach(this.threeScene, surface) : undefined;
			}
			this.ground.group.visible = !surface;
		}
		this.grid.sync(this.threeScene, scene, surface);
		syncBlocks(this.blocks, scene);
		this.dirty = false;
	}
}
