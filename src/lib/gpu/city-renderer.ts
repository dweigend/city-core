/** Owns the three.js scene and updates its instance buffers when the CityScene revision changes. */

import * as THREE from 'three/webgpu';
import type { CityScene } from '../sim/city-scene.ts';
import { findSceneTerrain } from '../sim/terrain/terrain.ts';
import { ceilingUniformBytes } from './ceiling-contours.ts';
import { EnvelopeOverlay } from './envelope-overlay.ts';
import { SHADOW_CASTER_LAYER } from './envelope-set-shadow.ts';
import type { EnvelopeStyle } from './envelope-style.ts';
import { FloraOverlay } from './flora/flora-overlay.ts';
import type { FloraStyle } from './flora/flora-style.ts';
import { FlowOverlay } from './flow-overlay.ts';
import type { CityStyle, PathsStyle } from './flow-style.ts';
import { GridOverlay } from './grid-overlay.ts';
import type { GridStyle } from './grid-style.ts';
import type {
	CityRendererOptions,
	LiveStageSpec,
	RenderStats,
	SunSpec
} from './renderer-options.ts';
import { configureRenderer } from './renderer-options.ts';
import { buildGround, buildScene, type Disposable, mountCanvas } from './renderer-stage.ts';
import { ShadowReceiver } from './shadow-receiver.ts';
import { SkywayOverlay } from './skyway-overlay.ts';
import type { SkywaysStyle } from './skyway-style.ts';
import { SpaceOverlay } from './space-overlay.ts';
import type { SpaceStyle } from './space-style.ts';
import { StageAtmosphere } from './stage-atmosphere.ts';
import { SunShadowWindow } from './sun-shadow-window.ts';
import { checkedHorizon } from './terrain-horizon.ts';
import { TerrainOverlay, type TerrainStyle } from './terrain-tiles.ts';

/** Owns the three.js backend and stage resources. Draws one scene at a time without subscribing. */
export class CityRenderer {
	readonly renderer: THREE.WebGPURenderer;
	readonly threeScene: THREE.Scene;
	readonly domElement: HTMLCanvasElement;
	private readonly terrain = new TerrainOverlay();
	/** A8 live appearance controls, retained when switching scenes. */
	readonly terrainStyle: TerrainStyle = this.terrain;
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

	/** A8 contact-shadow uniforms for custom materials in the stage. */
	readonly shadowReceiver = new ShadowReceiver();
	private readonly envelope = new EnvelopeOverlay({ shadowReceiver: this.shadowReceiver });
	/** Live A8 appearance controls and material palette for procedural building envelopes. */
	readonly envelopeStyle: EnvelopeStyle = this.envelope.style;
	private readonly flora = new FloraOverlay({ shadowReceiver: this.shadowReceiver });
	/** Live A8 season, look, wind and water controls of the greening. */
	readonly floraStyle: FloraStyle = this.flora.style;
	private readonly ground: ReturnType<typeof buildGround>;
	private readonly atmosphere: StageAtmosphere;
	private readonly shadowWindow: SunShadowWindow;
	private radius: number | null;
	private lastFrame: RenderStats = Object.freeze({ drawCalls: 0, frameMs: 0 });
	private readonly disposables: readonly Disposable[];
	private readonly ownedContainer?: HTMLElement;
	private disposal?: Promise<void>;
	private renderedScene: CityScene | null = null;
	/** Null forces a sync on the next render. */
	private renderedRevision: number | null = null;

	/** Allocates the stage and mounts a generated canvas when given a container. */
	constructor(options: CityRendererOptions = {}) {
		this.radius = checkedHorizon(options.horizon ?? null);
		this.renderer = configureRenderer(options);
		this.domElement = this.renderer.domElement;
		this.ground = buildGround(options.stage?.ground);
		const { scene, sun, disposables } = buildScene(this.ground, options.stage);
		this.threeScene = scene;
		sun.shadow.camera.layers.enable(SHADOW_CASTER_LAYER);
		this.shadowWindow = new SunShadowWindow(sun, this.shadowReceiver, options.stage);
		const { renderer, shadowWindow } = this;
		this.atmosphere = new StageAtmosphere(scene, renderer, shadowWindow, options.stage);
		this.ownedContainer = mountCanvas(this.renderer, options);
		this.disposables = disposables;
	}

	/** Camera-tracking radius in meters. Updates the draw layout on the next render. */
	get horizon(): number | null {
		return this.radius;
	}
	set horizon(value: number | null) {
		const radius = checkedHorizon(value);
		if (radius === this.radius) return;
		this.radius = radius;
		this.renderedRevision = null;
	}

	/** Patches the sun for the next render. Omitted fields keep their value, as in `setStage()`. */
	setSun(patch: SunSpec): void {
		this.requireActive();
		this.atmosphere.setSun(patch);
	}

	/**
	 * Changes `sun`, `background`, `fog` or `exposure` from the next render on. Omitted keys keep
	 * their value, and so do omitted `sun` fields. A `fog` object replaces the whole fog, and its
	 * omitted fields take the defaults. An invalid patch throws `RangeError` and changes nothing.
	 */
	setStage(patch: LiveStageSpec): void {
		this.requireActive();
		this.atmosphere.set(patch);
	}

	/** Defaults to true. Disable for static facade studies (tracks envelope/facade casters only). */
	get autoUpdateShadows(): boolean {
		return this.shadowWindow.sun.shadow.autoUpdate;
	}
	set autoUpdateShadows(value: boolean) {
		if (typeof value !== 'boolean') throw new RangeError('autoUpdateShadows must be boolean');
		this.shadowWindow.sun.shadow.autoUpdate = value;
		this.shadowWindow.sun.shadow.needsUpdate = true;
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

	/** Syncs scene data after a new revision, then updates streaming, culling and instance LODs for the camera. */
	render(scene: CityScene, camera: THREE.Camera): void {
		this.requireActive();
		const start = performance.now();
		this.syncScene(scene);
		this.terrain.track(camera, this.threeScene);
		this.grid.track();
		this.space.track();
		this.flow.track();
		this.skyways.track();
		const changed = this.envelope.track(camera);
		this.flora.step(this.renderer, camera);
		this.shadowWindow.update(this.threeScene, this.ground.group, camera, changed);
		this.renderer.info.reset();
		this.envelope.prepare(this.renderer, camera);
		this.renderer.render(this.threeScene, camera);
		this.lastFrame = Object.freeze({
			drawCalls: this.renderer.info.render.drawCalls,
			frameMs: performance.now() - start
		});
	}

	/** Idempotently releases shadows, buffers, backend and the mounted canvas. */
	dispose(): Promise<void> {
		if (this.disposal) return this.disposal;
		this.renderedScene = null;
		this.grid.dispose();
		this.space.dispose();
		this.terrain.dispose();
		this.ground.sync(false);
		this.flow.dispose();
		this.skyways.dispose();
		this.envelope.dispose();
		this.flora.dispose();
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
		const { revision } = scene;
		// Revisions keep static instance buffers off the per-frame path.
		if (scene === this.renderedScene && revision === this.renderedRevision) return;
		// Recorded only after success, so a failed sync retries on the next render.
		this.renderedRevision = null;
		const surface = findSceneTerrain(scene)?.currentSurface();
		const paving = this.flow.sync(this.renderer, this.threeScene, scene);
		this.ground.sync(!surface, paving);
		const tiles = this.terrain.sync(this.threeScene, surface, this.radius, paving);
		this.grid.sync(this.threeScene, scene, surface, tiles);
		this.space.sync(this.threeScene, scene);
		this.skyways.sync(this.threeScene, scene);
		this.flora.sync(this.renderer, this.threeScene, scene);
		const castersChanged = this.envelope.sync(this.threeScene, scene);
		if (castersChanged || this.autoUpdateShadows) this.shadowWindow.sun.shadow.needsUpdate = true;
		this.renderedScene = scene;
		this.renderedRevision = revision;
	}
}
