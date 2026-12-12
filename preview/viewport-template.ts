/** Sets up a CityScene viewport with its camera, GUI, frame loop, and teardown. */

import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import Stats from 'three/addons/libs/stats.module.js';
import * as THREE from 'three/webgpu';
import { CityRenderer, CityScene, type CitySceneOptions } from '#lib';

export interface CityTemplateOptions extends CitySceneOptions {
	/** Mount target for the canvas and panels. Defaults to #viewport. */
	readonly container?: HTMLElement;
	/** Heading of the scene control panel. */
	readonly title?: string;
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
export async function createCityTemplate(options: CityTemplateOptions = {}): Promise<CityTemplate> {
	const container = options.container ?? document.getElementById(defaults.containerId);
	if (!container) throw new Error(`Missing #${defaults.containerId}`);
	const scene = new CityScene(options);
	const renderer = await startRenderer(container);
	const { camera, controls } = buildCamera(renderer);
	const { gui, stats } = buildPanels(container, renderer, options.title ?? defaults.title);
	const stopResize = watchResize(container, renderer, camera);
	const viewport = { scene, renderer, camera, controls, gui, stats };
	const stopFrames = startFrameLoop(viewport, () => void dispose());

	let disposal: Promise<void> | undefined;
	function dispose(): Promise<void> {
		disposal ??= (async () => {
			stopFrames();
			stopResize();
			scene.pause();
			controls.dispose();
			gui.destroy();
			stats.dom.remove();
			await renderer.dispose();
		})();
		return disposal;
	}

	return { ...viewport, dispose };
}

async function startRenderer(container: HTMLElement): Promise<CityRenderer> {
	const renderer = new CityRenderer({ container });
	try {
		await renderer.init();
		// A newer run may have removed this canvas while the backend was starting.
		if (!renderer.domElement.isConnected) throw new DOMException('Run stopped', 'AbortError');
	} catch (error) {
		await renderer.dispose();
		throw error;
	}
	return renderer;
}

function buildCamera(renderer: CityRenderer): {
	camera: THREE.PerspectiveCamera;
	controls: OrbitControls;
} {
	const camera = new THREE.PerspectiveCamera(defaults.fieldOfView, 1, defaults.near, defaults.far);
	camera.position.set(...defaults.cameraPosition);
	const controls = new OrbitControls(camera, renderer.domElement);
	controls.enableDamping = true;
	controls.target.set(...defaults.target);
	return { camera, controls };
}

function buildPanels(
	container: HTMLElement,
	renderer: CityRenderer,
	title: string
): { gui: GUI; stats: Stats } {
	const stats = new Stats();
	stats.dom.style.position = 'absolute';
	container.appendChild(stats.dom);
	const gui = new GUI({ container, title });
	const info = gui.addFolder('renderer.stats');
	const metrics = {
		get drawCalls(): number {
			return renderer.stats.drawCalls;
		},
		get frameMs(): number {
			return renderer.stats.frameMs;
		}
	};
	info.add(metrics, 'drawCalls').disable().listen();
	info.add(metrics, 'frameMs').decimals(2).disable().listen();
	return { gui, stats };
}

function watchResize(
	container: HTMLElement,
	renderer: CityRenderer,
	camera: THREE.PerspectiveCamera
): () => void {
	function resize(): void {
		const { clientWidth: width, clientHeight: height } = container;
		camera.aspect = Math.max(1, width) / Math.max(1, height);
		camera.updateProjectionMatrix();
		renderer.setSize(width, height);
	}
	// The editor splitter can resize the viewport without resizing the window.
	const observer = new ResizeObserver(resize);
	observer.observe(container);
	resize();
	return () => observer.disconnect();
}

function startFrameLoop(
	{ scene, renderer, camera, controls, stats }: Omit<CityTemplate, 'dispose'>,
	onDetach: () => void
): () => void {
	function animate(): void {
		// A script can fail after setup, before the runner has its dispose export.
		if (!renderer.domElement.isConnected) {
			onDetach();
			return;
		}
		frame = requestAnimationFrame(animate);
		controls.update();
		renderer.render(scene, camera);
		stats.update();
	}
	let frame = requestAnimationFrame(animate);
	return () => cancelAnimationFrame(frame);
}
