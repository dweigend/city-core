/** Fits the world window into the shared viewport and owns the lab's orbit and frame loop. */

import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { OrthographicCamera, Vector3 } from 'three/webgpu';
import type { CityRenderer, CityScene, Terrain } from '#lib';
import { frameTimeDecimals, mobileWidth, mountViewportPanels } from '../../viewport-template.ts';

interface TerrainViewer {
	/** Shared lil-gui panel for the running script. */
	readonly gui: GUI;
	/** Continuous forward flight and a single jump along the current heading. */
	readonly flight: { flying: boolean; jump(): void };
	/** Cancels frames and releases the panels, orbit, observer and renderer once. */
	dispose(): Promise<void>;
}

/** CSS panel pixels, minimum clipping distance in meters and orbit clearance in radians. */
const viewport = {
	panel: 218,
	panelShare: 1 / 3,
	near: 0.1,
	clearance: 0.04,
	// Position, framing and far plane as multiples of the terrain extent.
	direction: [0.65, 1.9, 1.5],
	frame: 1.38,
	far: 6
} as const;

/** Horizon framing as a radius fraction, jump in meters, speed in m/s and frame cap in seconds. */
const travel = { frame: 0.87, jump: 2000, speed: 250, maxDelta: 0.1, milliseconds: 1000 } as const;

/** Starts a WebGPU session in #viewport. Export dispose from the editor for each run. */
export async function mountTerrainViewer(
	cityRenderer: CityRenderer,
	cityScene: CityScene,
	terrain: Terrain
): Promise<TerrainViewer> {
	const container = await startRenderer(cityRenderer);
	const panels = mountViewportPanels(container, 'Generative Terrain', viewport.panel);
	const orbit = mountOrbit(container, cityRenderer, terrain);
	const metrics = rendererMetrics(panels.gui);
	const dispose = releaseOnce(async () => {
		cancelAnimationFrame(frame);
		orbit.dispose();
		panels.dispose();
		cityScene.pause();
		await cityRenderer.dispose();
	});
	let previous = performance.now();
	function render(now: number): void {
		if (!cityRenderer.domElement.isConnected) return void dispose();
		frame = requestAnimationFrame(render);
		cityRenderer.render(cityScene, orbit.update((now - previous) / travel.milliseconds));
		metrics.drawCalls = cityRenderer.stats.drawCalls;
		metrics.frameMs = now - previous;
		previous = now;
		panels.stats.update();
	}
	let frame = requestAnimationFrame(render);
	return { gui: panels.gui, flight: orbit.flight, dispose };
}

/** Releases the owned canvas if initialization fails or the shell has already unmounted. */
async function startRenderer(cityRenderer: CityRenderer): Promise<HTMLElement> {
	const container = cityRenderer.domElement.parentElement;
	try {
		if (!container) throw new Error('Missing terrain viewport');
		await cityRenderer.init();
		if (!container.isConnected) throw new DOMException('Run stopped', 'AbortError');
		if (cityRenderer.backend !== 'webgpu') throw new Error('WebGPU is required');
		return container;
	} catch (error) {
		await cityRenderer.dispose();
		throw error;
	}
}

/** Drops the closure after teardown so cached editor modules release their renderer. */
function releaseOnce(release: (() => Promise<void>) | undefined): () => Promise<void> {
	let pending: Promise<void> | undefined;
	return () => {
		pending ??= release?.() ?? Promise.resolve();
		release = undefined;
		return pending;
	};
}

/** Displays actual frame intervals including time between submissions. */
function rendererMetrics(gui: GUI) {
	const metrics = { drawCalls: 0, frameMs: 0 };
	const folder = gui.addFolder('Renderer').close();
	folder.add(metrics, 'drawCalls').name('Draw calls').disable().listen();
	folder.add(metrics, 'frameMs').name('Frame (ms)').decimals(frameTimeDecimals).disable().listen();
	return metrics;
}

/** Preserves the user's target and zoom when a structural edit changes the extent. */
function mountOrbit(container: HTMLElement, renderer: CityRenderer, terrain: Terrain) {
	const camera = new OrthographicCamera();
	const controls = orbitControls(camera, renderer);
	const { flight, advance } = flightControls(camera, controls, renderer, terrain);
	let extent = 0;
	let horizon = renderer.horizon;
	const resize = () => fitCamera(camera, container, renderer, extent);
	const observer = new ResizeObserver(resize);
	observer.observe(container);
	const update = (seconds = 0) => {
		const next = frameExtent(terrain, renderer.horizon);
		if (horizon && !renderer.horizon) {
			flight.flying = false;
			controls.reset();
		}
		if (next !== extent || horizon !== renderer.horizon) {
			horizon = renderer.horizon;
			extent = next;
			placeCamera(camera, controls, extent, horizon);
			resize();
		}
		if (flight.flying) advance(Math.min(seconds, travel.maxDelta) * travel.speed);
		controls.update();
		return camera;
	};
	update();
	return {
		flight,
		update,
		dispose() {
			observer.disconnect();
			controls.dispose();
		}
	};
}

function orbitControls(camera: OrthographicCamera, renderer: CityRenderer): OrbitControls {
	camera.near = viewport.near;
	const controls = new OrbitControls(camera, renderer.domElement);
	controls.maxPolarAngle = Math.PI / 2 - viewport.clearance;
	controls.enableDamping = true;
	controls.zoomToCursor = true;
	return controls;
}

/** Keeps camera and orbit target on the same heading while the finite scene stays put. */
function flightControls(
	camera: OrthographicCamera,
	controls: OrbitControls,
	renderer: CityRenderer,
	terrain: Terrain
) {
	const direction = new Vector3();
	function advance(distance: number): void {
		if (!renderer.horizon) return;
		camera.getWorldDirection(direction).setY(0).normalize().multiplyScalar(distance);
		const { x, y, z } = controls.target;
		const rise = terrain.currentSurface().topAt(x + direction.x, z + direction.z) - y;
		direction.y = rise - Math.min(terrain.relief, Math.max(-terrain.relief, rise));
		controls.target.add(direction);
		camera.position.add(direction);
	}
	const flight = { flying: false, jump: () => advance(travel.jump) };
	return { flight, advance };
}

function frameExtent(terrain: Terrain, horizon: number | null): number {
	if (horizon) return horizon * travel.frame;
	return Math.max(terrain.size, terrain.relief, terrain.sea ?? 0);
}

function placeCamera(
	camera: OrthographicCamera,
	controls: OrbitControls,
	extent: number,
	horizon: number | null
): void {
	camera.far = (horizon ?? extent) * viewport.far;
	camera.position.set(...viewport.direction).multiplyScalar(extent);
	camera.position.add(controls.target);
}

/** Reserves space for the desktop panel when the editor splitter moves. */
function fitCamera(
	camera: OrthographicCamera,
	container: HTMLElement,
	renderer: CityRenderer,
	extent: number
) {
	const width = Math.max(1, container.clientWidth);
	const height = Math.max(1, container.clientHeight);
	const compact = window.matchMedia(`(max-width: ${mobileWidth}px)`).matches;
	const inset = compact ? 0 : Math.min(viewport.panel, width * viewport.panelShare);
	const scale = (viewport.frame * extent) / Math.min(width - inset, height);
	camera.left = ((inset - width) * scale) / 2;
	camera.right = ((inset + width) * scale) / 2;
	camera.top = (height * scale) / 2;
	camera.bottom = -camera.top;
	camera.updateProjectionMatrix();
	renderer.setSize(width, height);
}
