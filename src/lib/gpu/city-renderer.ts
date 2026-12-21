/** Owns the three.js scene and updates its instance buffers from CityScene changes. */

import * as THREE from 'three/webgpu';
import type { ChangeListener } from '../sim/city-node.ts';
import type { CityScene } from '../sim/city-scene.ts';
import { findSceneTerrain } from '../sim/terrain/terrain.ts';
import { ceilingUniformBytes } from './ceiling-contours.ts';
import { EnvelopeOverlay } from './envelope-overlay.ts';
import { SHADOW_CASTER_LAYER } from './envelope-set-draw.ts';
import type { EnvelopeStyle } from './envelope-style.ts';
import { FlowOverlay } from './flow-overlay.ts';
import type { CityStyle, PathsStyle } from './flow-style.ts';
import { GridOverlay } from './grid-overlay.ts';
import type { GridStyle } from './grid-style.ts';
import { type CityRendererOptions, defaults, type RenderStats } from './renderer-options.ts';
import {
	buildGround,
	buildScene,
	configureRenderer,
	type Disposable,
	mountCanvas
} from './renderer-stage.ts';
import { SkywayOverlay } from './skyway-overlay.ts';
import type { SkywaysStyle } from './skyway-style.ts';
import { SpaceOverlay } from './space-overlay.ts';
import type { SpaceStyle } from './space-style.ts';
import { SunShadowWindow } from './sun-shadow-window.ts';
import { checkedHorizon } from './terrain-horizon.ts';
import { TerrainStyle } from './terrain-tiles.ts';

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

	private readonly flow = new FlowOverlay();
	/** Live appearance of public paving and bridge markings. */
	readonly pathsStyle: PathsStyle = this.flow.paths;
	/** Live massing controls. These settings never edit Space or City. */
	readonly cityStyle: CityStyle = this.flow.city;

	private readonly skyways = new SkywayOverlay();
	/** Live A8 appearance controls for elevated skyways, cores, and ports. */
	readonly skywaysStyle: SkywaysStyle = this.skyways.style;

	private readonly envelope = new EnvelopeOverlay();
	/** Live A8 appearance controls and material palette for procedural building envelopes. */
	readonly envelopeStyle: EnvelopeStyle = this.envelope.style;
	private readonly ground = buildGround();
	private readonly sun: THREE.DirectionalLight;
	private readonly shadowWindow: SunShadowWindow;
	private radius: number | null = null;
	private lastFrame: RenderStats = Object.freeze({ drawCalls: 0, frameMs: 0 });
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
		const stage = buildScene(this.ground, fog);
		this.threeScene = stage.scene;
		this.sun = stage.sun;
		this.sun.shadow.camera.layers.enable(SHADOW_CASTER_LAYER);
		this.shadowWindow = new SunShadowWindow(this.sun);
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

	/** Defaults to true. Disable for static facade studies (tracks envelope/facade casters only). */
	get autoUpdateShadows(): boolean {
		return this.sun.shadow.autoUpdate;
	}
	set autoUpdateShadows(value: boolean) {
		if (typeof value !== 'boolean') throw new RangeError('autoUpdateShadows must be boolean');
		this.sun.shadow.autoUpdate = value;
		this.sun.shadow.needsUpdate = true;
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
		this.flow.track();
		this.skyways.track();
		const visibilityChanged = this.envelope.track(camera);
		this.updateShadows(camera, visibilityChanged);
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
		this.ground.sync(false);
		this.flow.dispose();
		this.skyways.dispose();
		this.envelope.dispose();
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

	/** Runs after all `track()` calls, because only visible casters count. */
	private updateShadows(camera: THREE.Camera, visibilityChanged: boolean): void {
		const { shadow } = this.sun;
		if (visibilityChanged || shadow.needsUpdate) {
			this.shadowWindow.fit(this.threeScene, this.ground.group);
			shadow.needsUpdate = true;
		}
		if (this.shadowWindow.follow(camera)) shadow.needsUpdate = true;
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
		const paving = this.flow.sync(this.renderer, this.threeScene, scene);
		this.ground.sync(!surface, paving);
		const tiles = this.terrain.sync(this.threeScene, surface, this.radius, paving);
		this.grid.sync(this.threeScene, scene, surface, tiles);
		this.space.sync(this.threeScene, scene);
		this.skyways.sync(this.threeScene, scene);
		const castersChanged = this.envelope.sync(this.threeScene, scene);
		if (castersChanged || this.autoUpdateShadows) this.sun.shadow.needsUpdate = true;
		// Cleared only after success, so a failed sync retries on the next render.
		this.dirty = false;
	}
}
