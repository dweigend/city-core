/** Mounts City Flow in #viewport and owns its orbit, frame loop, panels and renderer. */

import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Color, DirectionalLight, PerspectiveCamera } from 'three/webgpu';
import { City, CityRenderer, type CityScene, Grid, Paths } from '#lib';
import {
	mobileWidth,
	mountViewportPanels,
	releaseOnce,
	startRenderer
} from '../../viewport-template.ts';
import type { DistrictSettings } from './city-districts.ts';
import { addFlowControls, type FlowMetrics, watchFlow } from './city-flow-controls.ts';

const viewport = { panel: 238, fov: 45, near: 2, far: 1800, sky: 0xeeebe4 };
const poses = {
	Overview: { eye: [43, 329, 200], target: [-8, 4, 0] },
	River: { eye: [34, 20, 48], target: [16, 3, 4] }
} as const;
type Pose = keyof typeof poses;

/** Starts a scene in the shared shell. Export its one-time disposer from the editable script. */
export async function createCityFlowLab(
	scene: CityScene,
	settings: DistrictSettings
): Promise<{ dispose(): Promise<void> }> {
	const container = document.getElementById('viewport');
	if (!container) throw new Error('Missing #viewport');
	const paths = scene.children.find((child) => child instanceof Paths);
	const city = scene.children.find((child) => child instanceof City);
	const grid = scene.children.find((child) => child instanceof Grid);
	if (!paths || !city || !grid) throw new RangeError('City Flow needs a Grid, Paths and City');
	const renderer = new CityRenderer({ container });
	const host = await startRenderer(renderer, () => renderer.dispose());
	const panels = mountViewportPanels(host, 'City Flow', viewport.panel);
	const orbit = mountOrbit(host, renderer);
	const metrics = watchFlow(city, renderer);
	let stop: (() => void) | undefined;
	const dispose = releaseOnce(async () => {
		stop?.();
		scene.pause();
		orbit.dispose();
		panels.dispose();
		await renderer.dispose();
	});
	try {
		lighting(renderer);
		panels.gui.add(orbit, 'view', ['Overview', 'River']).name('View').onChange(orbit.place);
		addFlowControls(panels.gui, renderer, { scene, city, grid, paths }, settings, metrics);
		stop = startFrames(renderer, scene, orbit, panels, metrics, dispose);
		return { dispose };
	} catch (error) {
		await dispose();
		throw error;
	}
}

function startFrames(
	renderer: CityRenderer,
	scene: CityScene,
	orbit: ReturnType<typeof mountOrbit>,
	panels: ReturnType<typeof mountViewportPanels>,
	metrics: FlowMetrics,
	dispose: () => Promise<void>
): () => void {
	let frame = requestAnimationFrame(animate);
	return () => cancelAnimationFrame(frame);

	function animate(): void {
		if (!renderer.domElement.isConnected) return void dispose();
		try {
			metrics.update();
			orbit.controls.update();
			renderer.render(scene, orbit.camera);
			panels.stats.update();
			frame = requestAnimationFrame(animate);
		} catch (error) {
			void dispose();
			throw error;
		}
	}
}

function lighting(renderer: CityRenderer): void {
	renderer.gridStyle.visible = false;
	renderer.terrainStyle.contours = 0.12;
	renderer.threeScene.fog = null;
	renderer.threeScene.background = new Color(viewport.sky);
	renderer.threeScene.traverse((light) => {
		if (!(light instanceof DirectionalLight) || !light.castShadow) return;
		light.position.set(105, 220, 85);
		Object.assign(light.shadow.camera, {
			left: -185,
			right: 185,
			top: 185,
			bottom: -185,
			far: 520
		});
		light.shadow.camera.updateProjectionMatrix();
		light.shadow.normalBias = 0.13;
	});
}

function mountOrbit(host: HTMLElement, renderer: CityRenderer) {
	const camera = new PerspectiveCamera(viewport.fov, 1, viewport.near, viewport.far);
	const controls = new OrbitControls(camera, renderer.domElement);
	controls.maxPolarAngle = Math.PI / 2 - 0.025;
	controls.enableDamping = true;
	controls.zoomToCursor = true;
	const resize = () => fitView(host, renderer, camera);
	const observer = new ResizeObserver(resize);
	const place = (view: Pose) => {
		const { eye, target } = poses[view];
		camera.position.fromArray(eye);
		controls.target.fromArray(target);
		controls.update();
	};
	observer.observe(host);
	resize();
	place('Overview');
	return {
		camera,
		controls,
		view: 'Overview' as Pose,
		place,
		dispose() {
			observer.disconnect();
			controls.dispose();
		}
	};
}

function fitView(host: HTMLElement, renderer: CityRenderer, camera: PerspectiveCamera): void {
	const width = Math.max(1, host.clientWidth);
	const height = Math.max(1, host.clientHeight);
	const panel = window.innerWidth > mobileWidth ? Math.min(viewport.panel, width / 3) : 0;
	const available = Math.max(1, width - panel);
	camera.zoom = 0.85 * Math.min(1, available / height);
	camera.setViewOffset(available, height, 0, 0, width, height);
	renderer.setSize(width, height);
}
