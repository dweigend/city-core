/** Sets up a CityScene viewport and shares renderer start, panels and teardown with lab viewers. */

import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import Stats from 'three/addons/libs/stats.module.js';
import * as THREE from 'three/webgpu';
import { CityRenderer, type CityRendererOptions, CityScene, type CitySceneOptions } from '#lib';

export interface CityTemplateOptions
	extends CitySceneOptions,
		Pick<CityRendererOptions, 'antialias'> {
	/** Mount target for the canvas and panels. Defaults to #viewport. */
	readonly container?: HTMLElement;
	/** Heading of the scene control panel. */
	readonly title?: string;
	/** Render a static study on scene, GUI, orbit and layout changes only. */
	readonly renderOnDemand?: boolean;
}

export interface CityTemplate {
	/** Paused simulation driven by the script. */
	readonly scene: CityScene;
	/** Initialized renderer for this viewport. */
	readonly renderer: CityRenderer;
	/** Perspective camera updated on resize. */
	readonly camera: THREE.PerspectiveCamera;
	/** Orbit navigation attached to the canvas. */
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
	...sceneOptions
}: CityTemplateOptions = {}): Promise<CityTemplate> {
	const container = target ?? document.getElementById(defaults.containerId);
	if (!container) throw new Error(`Missing #${defaults.containerId}`);
	const scene = new CityScene(sceneOptions);
	const renderer = new CityRenderer({ container, antialias });
	await startRenderer(renderer, () => renderer.dispose());
	const { camera, controls } = buildCamera(renderer);
	const panels = mountViewportPanels(container, title);
	const { gui, stats } = panels;
	const viewport = { scene, renderer, camera, controls, gui, stats };
	const frames = startFrameLoop(viewport, () => void dispose(), renderOnDemand);
	const stopResize = watchResize(container, viewport, frames.request);
	const dispose = releaseOnce(async () => {
		frames.stop();
		stopResize();
		scene.pause();
		controls.dispose();
		panels.dispose();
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
	stats.dom.style.position = 'absolute';
	stats.dom.style.top = 'env(safe-area-inset-top)';
	stats.dom.style.left = 'env(safe-area-inset-left)';
	container.append(stats.dom);
	const gui = new GUI({ container, title, width });
	const stopLayout = watchMobileLayout((mobile) => {
		if (mobile) gui.close();
		else gui.open();
	});
	function dispose(): void {
		stopLayout();
		gui.destroy();
		stats.dom.remove();
	}
	return { gui, stats, dispose };
}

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
	const calls = info.add(metrics, 'drawCalls').disable();
	const time = info.add(metrics, 'frameMs').decimals(frameTimeDecimals).disable();
	return () => {
		const changed = metrics.drawCalls !== renderer.stats.drawCalls;
		Object.assign(metrics, renderer.stats);
		if (changed) calls.updateDisplay();
		time.updateDisplay();
	};
}

function watchResize(
	container: HTMLElement,
	{ renderer, camera }: Pick<CityTemplate, 'renderer' | 'camera'>,
	request: () => void
): () => void {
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

function startFrameLoop(
	{ scene, renderer, camera, controls, gui, stats }: Omit<CityTemplate, 'dispose'>,
	onDetach: () => void,
	onDemand = false
) {
	const updateStats = addRendererStats(gui, renderer);
	let frame = 0;
	function request(): void {
		if (!frame) frame = requestAnimationFrame(animate);
	}
	const draw = guardFrame(() => {
		controls.update();
		renderer.render(scene, camera);
		updateStats();
		stats.update();
	});
	function animate(now: number): void {
		frame = 0;
		if (!renderer.domElement.isConnected) {
			onDetach();
			return;
		}
		if (!onDemand) request();
		draw(now);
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
