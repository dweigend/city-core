/** Owns the three.js scene and updates its instance buffers from CityScene changes. */

import * as THREE from 'three/webgpu';
import type { ChangeListener } from '../sim/city-node.ts';
import type { CityScene } from '../sim/city-scene.ts';
import { findSceneTerrain } from '../sim/terrain/terrain.ts';
import { ceilingUniformBytes } from './ceiling-contours.ts';
import { GridOverlay } from './grid-overlay.ts';
import type { GridStyle } from './grid-style.ts';
import { defaults as blockDefaults, buildBoxes, syncBlocks } from './placeholder-blocks.ts';
import {
	buildGround,
	buildScene,
	configureRenderer,
	type Disposable,
	mountCanvas
} from './renderer-stage.ts';
import { SpaceOverlay } from './space-overlay.ts';
import type { SpaceStyle } from './space-style.ts';
import { checkedHorizon } from './terrain-horizon.ts';
import { TerrainStyle } from './terrain-tiles.ts';

export interface CityRendererOptions {
	/** Streaming radius in meters. Zero or null (default) selects the finite terrain crop. */
	readonly horizon?: number | null;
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
	blocks: blockDefaults.layout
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
	/** A8 live line opacities and visibility of the grid overlay, retained across scenes. */
	readonly gridStyle: GridStyle = this.grid.style;

	private readonly space = new SpaceOverlay(() => ceilingUniformBytes(this.renderer));
	/** A8 Space appearance settings and a temporary ceiling preview for the current scene. */
	readonly spaceStyle: SpaceStyle = this.space.style;

	private readonly ground = buildGround();
	private radius: number | null = null;
	private lastFrame: RenderStats = Object.freeze({ drawCalls: 0, frameMs: 0 });
	private readonly blocks = buildBoxes(defaults.blocks.capacity);
	private readonly disposables: readonly Disposable[];
	private readonly ownedContainer?: HTMLElement;
	private disposal?: Promise<void>;
	private watched: CityScene | null = null;
	private dirty = true;
	private readonly markDirty: ChangeListener = () => {
		this.dirty = true;
	};

	/** Allocates the stage and mounts a generated canvas when given a container. */
	constructor(options: CityRendererOptions = {}) {
		this.radius = checkedHorizon(options.horizon ?? null);
		this.renderer = configureRenderer(
			options.canvas,
			options.antialias === undefined ? true : options.antialias,
			options.pixelRatio === undefined
				? Math.min(window.devicePixelRatio || 1, defaults.maxPixelRatio)
				: options.pixelRatio,
			defaults.exposure
		);
		this.domElement = this.renderer.domElement;
		const fallback = { width: defaults.canvasWidth, height: defaults.canvasHeight };
		this.ownedContainer = mountCanvas(this.renderer, options.container, !options.canvas, fallback);
		const fog = { near: defaults.fogNear, far: defaults.fogFar };
		const stage = buildScene(this.ground, this.blocks, fog);
		this.threeScene = stage.scene;
		this.disposables = stage.disposables;
	}

	/** Camera-tracking radius in meters. Updates the draw layout on the next render. */
	get horizon(): number | null {
		return this.radius;
	}
	set horizon(value: number | null) {
		const radius = checkedHorizon(value);
		if (radius === this.radius) return;
		this.radius = radius;
		this.dirty = true;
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
		this.requireActive();
		await this.renderer.init();
		this.requireActive();
	}

	/** Resizes the drawing surface in CSS pixels, clamped to at least one per axis. */
	setSize(width: number, height: number): void {
		this.requireActive();
		if (!Number.isFinite(width) || !Number.isFinite(height))
			throw new RangeError('width and height must be finite');
		this.renderer.setSize(Math.max(1, Math.floor(width)), Math.max(1, Math.floor(height)));
	}

	/** Uses the live camera each frame. A8 instance uploads follow scene changes only. */
	render(scene: CityScene, camera: THREE.Camera): void {
		this.requireActive();
		const start = performance.now();
		this.syncScene(scene);
		this.terrain.track(camera, this.threeScene);
		this.grid.track();
		this.space.track();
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
		this.space.dispose();
		this.terrain.dispose();
		this.blocks.dispose();
		for (const item of this.disposables) item.dispose();
		if (this.domElement.parentElement === this.ownedContainer) this.domElement.remove();
		this.disposal = this.renderer.dispose().catch((error: unknown) => {
			// Three.js rethrows a failed init from dispose().
			if (this.renderer.initialized) throw error;
		});
		return this.disposal;
	}

	private requireActive(): void {
		if (this.disposal) throw new Error('CityRenderer has been disposed');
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
		this.ground.group.visible = !surface;
		const tiles = this.terrain.sync(this.threeScene, surface, this.radius);
		this.grid.sync(this.threeScene, scene, surface, tiles);
		this.space.sync(this.threeScene, scene);
		syncBlocks(this.blocks, scene);
		this.dirty = false;
	}
}
