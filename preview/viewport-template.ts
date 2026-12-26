/** Sets up a CityScene viewport and shares renderer start, panels and teardown with lab viewers. */

import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import Stats from 'three/addons/libs/stats.module.js';
import * as THREE from 'three/webgpu';
import { CityRenderer, type CityRendererOptions, CityScene, type CitySceneOptions } from '#lib';

export type CityTemplateOptions = CitySceneOptions &
	Pick<CityRendererOptions, 'antialias' | 'stage'> & {
		/** Mount target for the canvas and panels. Defaults to #viewport. */
		readonly container?: HTMLElement;
		/** Heading of the scene control panel. */
		readonly title?: string;
		/** Render a static study on scene, GUI, orbit and layout changes only. */
		readonly renderOnDemand?: boolean;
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

/** Maximum mobile viewport width in CSS pixels, shared with the grid camera. */
export const mobileWidth = 820;

/** Decimal places for frame durations displayed in milliseconds. */
export const frameTimeDecimals = 2;

/** Viewport mount, initial pose in meters and vertical field of view in degrees. */
export const defaults = {
	containerId: 'viewport',
	title: 'city-core',
	cameraPosition: [58, 48, 58],
	target: [0, 0, 0],
	fieldOfView: 45,
	near: 0.1,
	far: 400
} as const;

/** Mounts a live scene in the viewport. Export its dispose function for script teardown. */
export async function createCityTemplate({
	container: target,
	title = defaults.title,
	renderOnDemand,
	antialias,
	stage,
	...sceneOptions
}: CityTemplateOptions = {}): Promise<CityTemplate> {
	const container = target ?? document.getElementById(defaults.containerId);
	if (!container) throw new Error(`Missing #${defaults.containerId}`);
	const scene = new CityScene(sceneOptions);
	const renderer = new CityRenderer({ container, antialias, stage });
	await startRenderer(renderer, () => renderer.dispose());
	const { dispose: removePanels, ...panels } = mountViewportPanels(container, title);
	const viewport = { scene, renderer, ...buildCamera(renderer), ...panels };
	const frames = startFrameLoop(viewport, () => void dispose(), renderOnDemand);
	const stopResize = watchResize(container, viewport, frames.request);
	const dispose = releaseOnce(async () => {
		frames.stop();
		stopResize();
		scene.pause();
		viewport.controls.dispose();
		removePanels();
		await renderer.dispose();
	});
	return { ...viewport, dispose };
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

/** Applies the current layout and subsequent breakpoint changes until the caller unsubscribes. */
export function watchMobileLayout(apply: (mobile: boolean) => void): () => void {
	const query = window.matchMedia(`(max-width: ${mobileWidth}px)`);
	const update = () => apply(query.matches);
	update();
	query.addEventListener('change', update);
	return () => query.removeEventListener('change', update);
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

function buildCamera(renderer: CityRenderer) {
	const camera = new THREE.PerspectiveCamera(defaults.fieldOfView, 1, defaults.near, defaults.far);
	camera.position.set(...defaults.cameraPosition);
	const controls = new OrbitControls(camera, renderer.domElement);
	controls.enableDamping = true;
	controls.target.set(...defaults.target);
	return { camera, controls };
}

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

function watchResize(container: HTMLElement, viewport: Viewport, request: () => void): () => void {
	const { renderer, camera } = viewport;
	function resize(): void {
		const { clientWidth: width, clientHeight: height } = container;
		camera.aspect = Math.max(1, width) / Math.max(1, height);
		camera.updateProjectionMatrix();
		renderer.setSize(width, height);
		request();
	}
	// The editor splitter can resize the viewport without resizing the window.
	const observer = new ResizeObserver(resize);
	observer.observe(container);
	resize();
	return () => observer.disconnect();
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
