/** Mounts the coordinate-free closed-loop Skyways Live verification lab inside #viewport. */

import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Color, DirectionalLight, PerspectiveCamera } from 'three/webgpu';
import { City, CityRenderer, type CityScene, Paths, Skyways, Terrain } from '#lib';
import {
	mobileWidth,
	mountViewportPanels,
	releaseOnce,
	startRenderer
} from '../../viewport-template.ts';
import { type LiveControlsHost, type LiveOrbit, mountLiveControls } from './live-controls.ts';
import { LiveSkywayHost, type LiveTickOutput } from './live-sim.ts';

const viewport = { panel: 248, fov: 45, near: 2, far: 1800, sky: 0xeeebe4, tickMs: 650 };
const poses = {
	Overview: { eye: [145, 155, 170], target: [-6, 18, 0] },
	'Close-Up': { eye: [-18, 62, 42], target: [-72, 34, -14] }
} as const;
type Pose = keyof typeof poses;

/** Mounts a CityScene wired to the deterministic coordinate-free LiveSkywayHost (PR 6). */
export async function createSkywaysLiveLab(
	scene: CityScene,
	initialTicks = 8
): Promise<{ dispose(): Promise<void> }> {
	const container = document.getElementById('viewport');
	if (!container) throw new Error('Missing #viewport');
	const nodes = resolveSceneNodes(scene);
	const renderer = new CityRenderer({ container });
	const hostEl = await startRenderer(renderer, () => renderer.dispose());
	const panels = mountViewportPanels(hostEl, 'Skyways Live', viewport.panel);
	const orbit = mountOrbit(hostEl, renderer);
	const sim = new LiveSkywayHost(nodes.skyways.topology, scene.seed);
	let stop: (() => void) | undefined;
	const dispose = releaseOnce(async () => {
		stop?.();
		scene.pause();
		orbit.dispose();
		panels.dispose();
		await renderer.dispose();
	});
	try {
		configureRenderer(renderer);
		const controlsHost = createControlsHost(panels.gui, renderer, nodes, orbit, sim, initialTicks);
		const updateMetrics = mountLiveControls(controlsHost);
		stop = startFrames(renderer, scene, orbit, panels, controlsHost, updateMetrics, dispose);
		return { dispose };
	} catch (error) {
		await dispose();
		throw error;
	}
}

interface SceneNodes {
	readonly city: City;
	readonly paths: Paths;
	readonly skyways: Skyways;
	readonly liveLayer: Skyways;
	readonly terrain?: Terrain;
}

function resolveSceneNodes(scene: CityScene): SceneNodes {
	const city = scene.children.find((c): c is City => c instanceof City);
	const paths = scene.children.find((c): c is Paths => c instanceof Paths);
	const skyways = scene.children.find((c): c is Skyways => c instanceof Skyways);
	const terrain = scene.children.find((c): c is Terrain => c instanceof Terrain);
	if (!city || !paths || !skyways)
		throw new RangeError('Skyways Live lab needs sibling Paths, City, and Skyways');
	const liveLayer =
		(skyways.children.find((c) => c.name === 'live') as Skyways | undefined) ?? skyways;
	return { city, paths, skyways, liveLayer, terrain };
}

function createControlsHost(
	gui: LiveControlsHost['gui'],
	renderer: CityRenderer,
	nodes: SceneNodes,
	orbit: LiveOrbit,
	sim: LiveSkywayHost,
	initialTicks: number
): LiveControlsHost {
	let lastOut: LiveTickOutput | undefined;
	for (let i = 0; i < initialTicks; i++) lastOut = applyTick(sim, nodes.liveLayer);
	return {
		gui,
		renderer,
		skyways: nodes.skyways,
		city: nodes.city,
		paths: nodes.paths,
		terrain: nodes.terrain,
		orbit,
		playing: true,
		stepOnce: () => {
			lastOut = applyTick(sim, nodes.liveLayer);
			return lastOut;
		},
		resetLoop: () => {
			sim.reset();
			nodes.liveLayer.setValues({ requests: [], loads: [] });
			lastOut = undefined;
		},
		setDemand: (scale) => sim.setDemandScale(scale),
		lastOutput: () => lastOut
	};
}

function applyTick(sim: LiveSkywayHost, liveLayer: Skyways): LiveTickOutput {
	const out = sim.step(liveLayer.reports);
	if (out.structureChanged) liveLayer.setValues({ requests: out.requests, loads: out.loads });
	else liveLayer.setValues({ loads: out.loads });
	return out;
}

function configureRenderer(renderer: CityRenderer): void {
	renderer.gridStyle.visible = false;
	renderer.spaceStyle.visible = false;
	renderer.cityStyle.ports = false;
	renderer.skywaysStyle.colorMode = 'load';
	renderer.skywaysStyle.cores = true;
	renderer.terrainStyle.contours = 0.12;
	renderer.threeScene.fog = null;
	renderer.threeScene.background = new Color(viewport.sky);
	renderer.threeScene.traverse((light) => {
		if (!(light instanceof DirectionalLight) || !light.castShadow) return;
		light.shadow.camera.left = -180;
		light.shadow.camera.right = 180;
		light.shadow.camera.top = 180;
		light.shadow.camera.bottom = -180;
	});
}

function startFrames(
	renderer: CityRenderer,
	scene: CityScene,
	orbit: ReturnType<typeof mountOrbit>,
	panels: ReturnType<typeof mountViewportPanels>,
	host: LiveControlsHost,
	updateMetrics: () => void,
	dispose: () => Promise<void>
): () => void {
	let lastTick = performance.now();
	let frame = requestAnimationFrame(animate);
	return () => cancelAnimationFrame(frame);

	function animate(now: number): void {
		if (!renderer.domElement.isConnected) return void dispose();
		try {
			if (host.playing && now - lastTick >= viewport.tickMs) {
				lastTick = now;
				host.stepOnce();
			}
			orbit.controls.update();
			renderer.render(scene, orbit.camera);
			updateMetrics();
			panels.stats.update();
			frame = requestAnimationFrame(animate);
		} catch (error) {
			void dispose();
			throw error;
		}
	}
}

function mountOrbit(
	host: HTMLElement,
	renderer: CityRenderer
): LiveOrbit & {
	readonly camera: PerspectiveCamera;
	readonly controls: OrbitControls;
	dispose(): void;
} {
	const camera = new PerspectiveCamera(viewport.fov, 1, viewport.near, viewport.far);
	const controls = new OrbitControls(camera, renderer.domElement);
	controls.enableDamping = true;
	const state = { view: 'Overview' as Pose, camera, controls, place, dispose };
	function resize(): void {
		const width = Math.max(host.clientWidth, 1);
		const height = Math.max(host.clientHeight, 1);
		renderer.setSize(width, height);
		camera.aspect = width / height;
		camera.updateProjectionMatrix();
	}
	function place(): void {
		const pose = poses[state.view];
		const scale = host.clientWidth <= mobileWidth ? 1.15 : 1;
		camera.position.set(pose.eye[0] * scale, pose.eye[1] * scale, pose.eye[2] * scale);
		controls.target.set(pose.target[0], pose.target[1], pose.target[2]);
		controls.update();
	}
	const observer = new ResizeObserver(resize);
	observer.observe(host);
	resize();
	place();
	return state;
	function dispose(): void {
		observer.disconnect();
		controls.dispose();
	}
}
