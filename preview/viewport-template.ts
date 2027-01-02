/** Sets up a CityScene viewport and shares renderer start, panels and teardown with demo viewers. */

import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import Stats from 'three/addons/libs/stats.module.js';
import type * as THREE from 'three/webgpu';
import { CityRenderer, type CityRendererOptions, CityScene, type CitySceneOptions } from '#lib';
import { publishGpuCapture } from './gpu-capture.ts';
import {
	buildCamera,
	buildGround,
	type CameraOptions,
	defaults as cameraDefaults,
	type GroundOptions,
	watchMobileLayout,
	watchViewportSize
} from './viewport-camera.ts';

export { mobileWidth, watchMobileLayout } from './viewport-camera.ts';

export type CityTemplateOptions = CitySceneOptions &
	Pick<CityRendererOptions, 'antialias' | 'stage' | 'horizon'> & {
		/** Mount target for the canvas and panels. Defaults to #viewport. */
		readonly container?: HTMLElement;
		/** Heading of the scene control panel. */
		readonly title?: string;
		/** Render a static study on scene, GUI, orbit and layout changes only. */
		readonly renderOnDemand?: boolean;
		/** Initial pose and lens. Omitted fields use the camera defaults. */
		readonly camera?: CameraOptions;
		/** Matte shadow-receiving floor that replaces the renderer's fallback ground. */
		readonly ground?: boolean | GroundOptions;
	};

export interface CityTemplate {
	/** Paused simulation driven by the script. */
	readonly scene: CityScene;
	readonly renderer: CityRenderer;
	/** Perspective camera updated on resize. */
	readonly camera: THREE.PerspectiveCamera;
	readonly controls: OrbitControls;
	/** Panel for live scene controls and renderer statistics. */
	readonly gui: GUI;
	/** Frame monitor attached to the viewport. */
	readonly stats: Stats;
	/** Idempotently stops playback and frames, disconnects observers and releases GPU resources. */
	dispose(): Promise<void>;
}

/** Decimal places for frame durations displayed in milliseconds. */
export const frameTimeDecimals = 2;

/** Viewport mount and panel heading, plus the camera defaults. */
export const defaults = {
	containerId: 'viewport',
	title: 'city-core',
	...cameraDefaults
} as const;

/**
 * Mounts a live scene in the viewport. Export its dispose function for script teardown. A failed
 * mount releases everything it created and rethrows.
 */
export async function createCityTemplate({
	container: target,
	title = defaults.title,
	renderOnDemand,
	antialias,
	stage,
	horizon,
	camera: cameraOptions,
	ground,
	...sceneOptions
}: CityTemplateOptions = {}): Promise<CityTemplate> {
	const container = target ?? document.getElementById(defaults.containerId);
	if (!container) throw new Error(`Missing #${defaults.containerId}`);
	const scene = new CityScene(sceneOptions);
	const rendererStage = ground ? { ...stage, ground: false } : stage;
	const renderer = new CityRenderer({ container, antialias, horizon, stage: rendererStage });
	const cleanups: (() => unknown)[] = [() => renderer.dispose(), () => scene.pause()];
	const dispose = releaseOnce(async () => {
		for (const cleanup of cleanups.reverse()) await cleanup();
	});
	await startRenderer(renderer, dispose);
	try {
		if (ground) cleanups.push(buildGround(renderer, ground));
		cleanups.push(publishGpuCapture(renderer));
		const { dispose: removePanels, ...panels } = mountViewportPanels(container, title);
		cleanups.push(removePanels);
		const viewport = { scene, renderer, ...buildCamera(renderer, cameraOptions), ...panels };
		cleanups.push(() => viewport.controls.dispose());
		const frames = startFrameLoop(viewport, () => void dispose(), renderOnDemand);
		cleanups.push(frames.stop);
		cleanups.push(watchViewportSize(container, viewport, frames.request));
		return { ...viewport, dispose };
	} catch (error) {
		await dispose();
		throw error;
	}
}

/**
 * Starts a mounted renderer and returns the element hosting its canvas. Awaits `release` and
 * rethrows when the start fails, a newer run removed the canvas or `isWebGPU` reports false.
 */
export async function startRenderer(
	renderer: { readonly domElement: HTMLCanvasElement; init(): Promise<unknown> },
	release: () => Promise<void>,
	isWebGPU?: () => boolean
): Promise<HTMLElement> {
	try {
		await renderer.init();
		const host = renderer.domElement.parentElement;
		if (!host?.isConnected) throw new DOMException('Run stopped', 'AbortError');
		if (isWebGPU && !isWebGPU()) throw new Error('WebGPU is required');
		return host;
	} catch (error) {
		await release();
		throw error;
	}
}

/** Shares one teardown across calls, then drops it: a cached editor module keeps its disposer. */
export function releaseOnce(release: (() => Promise<void>) | undefined): () => Promise<void> {
	let disposal: Promise<void> | undefined;
	return () => {
		disposal ??= release?.() ?? Promise.resolve();
		release = undefined;
		return disposal;
	};
}

/** Window event sent when frames draw again after a reported failure. */
export const frameRecovered = 'frame-recovered';

/**
 * Reports a failing frame once and keeps the loop alive, so undoing the edit that caused it brings
 * the picture back. The playground shell shows reported errors.
 */
export function guardFrame(draw: (now: number) => void): (now: number) => void {
	let failing = false;
	return (now) => {
		try {
			draw(now);
			if (failing) window.dispatchEvent(new Event(frameRecovered));
			failing = false;
		} catch (error) {
			if (!failing) reportError(error);
			failing = true;
		}
	};
}

/** Mounts Stats and responsive controls in the viewport. Dispose both before replacing the run. */
export function mountViewportPanels(
	container: HTMLElement,
	title: string,
	width?: number
): { readonly gui: GUI; readonly stats: Stats; dispose(): void } {
	const stats = new Stats();
	const [top, left] = ['env(safe-area-inset-top)', 'env(safe-area-inset-left)'];
	Object.assign(stats.dom.style, { position: 'absolute', top, left });
	container.append(stats.dom);
	const gui = new GUI({ container, title, width });
	const stopLayout = watchMobileLayout((mobile) => void gui.open(!mobile));
	function dispose(): void {
		stopLayout();
		gui.destroy();
		stats.dom.remove();
	}
	return { gui, stats, dispose };
}

type Viewport = Omit<CityTemplate, 'dispose'>;

function addRendererStats(gui: GUI, renderer: CityRenderer) {
	const info = gui.addFolder('renderer.stats');
	const metrics = { backend: renderer.backend ?? '', drawCalls: 0, frameMs: 0 };
	info.add(metrics, 'backend').disable();
	info.add(metrics, 'drawCalls').disable();
	info.add(metrics, 'frameMs').name('CPU frame (ms)').decimals(frameTimeDecimals).disable();
	return () => {
		Object.assign(metrics, renderer.stats);
		for (const controller of info.controllers) controller.updateDisplay();
	};
}

/** Averages requested frame intervals only. The default panels count idle pauses as slow frames. */
function frameMeter(stats: Stats) {
	const fps = stats.addPanel(new Stats.Panel('FPS', '#0ff', '#002'));
	stats.dom.replaceChildren(fps.dom);
	let [sum, count] = [0, 0];
	return (interval: number) => {
		[sum, count] = [sum + interval, count + 1];
		if (sum < 500) return;
		fps.update((1000 * count) / sum, 100);
		sum = count = 0;
	};
}

function startFrameLoop(viewport: Viewport, onDetach: () => void, onDemand = false) {
	const { scene, renderer, camera, controls, gui, stats } = viewport;
	const updateStats = addRendererStats(gui, renderer);
	const measure = frameMeter(stats);
	let [frame, requestedAt] = [0, 0];
	function request(): void {
		if (!frame) frame = requestAnimationFrame(animate);
	}
	const draw = guardFrame(() => {
		controls.update();
		renderer.render(scene, camera);
		updateStats();
	});
	function animate(now: number) {
		frame = 0;
		if (!renderer.domElement.isConnected) return onDetach();
		if (!onDemand) request();
		draw(now);
		if (requestedAt) measure(now - requestedAt);
		requestedAt = frame ? now : 0;
	}
	if (onDemand) {
		scene.addEventListener('change', request);
		controls.addEventListener('change', request);
		gui.onChange(request);
	}
	function stop(): void {
		cancelAnimationFrame(frame);
		scene.removeEventListener('change', request);
		controls.removeEventListener('change', request);
	}
	return { request, stop };
}
