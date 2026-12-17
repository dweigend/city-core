/** Mounts the CPU massing & ports verification lab inside #viewport with live lil-gui controls. */

import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { Color, DirectionalLight, PerspectiveCamera } from 'three/webgpu';
import { City, CityRenderer, type CityScene, Paths, type PortKind } from '#lib';
import {
	mobileWidth,
	mountViewportPanels,
	releaseOnce,
	startRenderer
} from '../../viewport-template.ts';

const viewport = { panel: 248, fov: 45, near: 2, far: 1800, sky: 0xeeebe4 };
const poses = {
	Overview: { eye: [145, 165, 175], target: [-6, 16, 0] },
	'Close-Up': { eye: [28, 42, 92], target: [4, 14, 34] }
} as const;
type Pose = keyof typeof poses;

/** Mounts a CityScene with active massing and derived ports. Export dispose from the script. */
export async function createCityPortsLab(scene: CityScene): Promise<{ dispose(): Promise<void> }> {
	const container = document.getElementById('viewport');
	if (!container) throw new Error('Missing #viewport');
	const city = scene.children.find((child) => child instanceof City);
	const paths = scene.children.find((child) => child instanceof Paths);
	if (!city || !paths) throw new RangeError('City Ports lab needs sibling Paths and City');
	const renderer = new CityRenderer({ container });
	const host = await startRenderer(renderer, () => renderer.dispose());
	const panels = mountViewportPanels(host, 'City Massing & Ports', viewport.panel);
	const orbit = mountOrbit(host, renderer);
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
		const updateMetrics = addControls(panels.gui, renderer, scene, city, paths, orbit);
		stop = startFrames(renderer, scene, orbit, panels, updateMetrics, dispose);
		return { dispose };
	} catch (error) {
		await dispose();
		throw error;
	}
}

function configureRenderer(renderer: CityRenderer): void {
	renderer.gridStyle.visible = false;
	renderer.spaceStyle.visible = false;
	renderer.cityStyle.ports = true;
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

function addControls(
	gui: GUI,
	renderer: CityRenderer,
	scene: CityScene,
	city: City,
	paths: Paths,
	orbit: ReturnType<typeof mountOrbit>
): () => void {
	gui.add(orbit, 'view', ['Overview', 'Close-Up']).name('View').onChange(orbit.place);
	const state = {
		minFloors: city.massing?.minFloors ?? 2,
		maxFloors: city.massing?.maxFloors ?? 14,
		setbacks: city.massing?.setbacks ?? true,
		showPorts: renderer.cityStyle.ports,
		reroll: () => scene.reroll()
	};
	const applyMassing = () => {
		if (state.maxFloors < state.minFloors) state.maxFloors = state.minFloors;
		city.setValues({
			massing: { minFloors: state.minFloors, maxFloors: state.maxFloors, setbacks: state.setbacks }
		});
	};
	const folder = gui.addFolder('Massing & Ports');
	folder.add(state, 'minFloors', 1, 10, 1).name('Min floors').onChange(applyMassing);
	folder.add(state, 'maxFloors', 2, 24, 1).name('Max floors').onChange(applyMassing);
	folder.add(state, 'setbacks').name('Setbacks').onChange(applyMassing);
	folder
		.add(state, 'showPorts')
		.name('Show ports')
		.onChange((value: boolean) => {
			renderer.cityStyle.ports = value;
		});
	folder.add(state, 'reroll').name('Reroll seed');
	return addMetrics(gui, city, paths, renderer);
}

function addMetrics(gui: GUI, city: City, paths: Paths, renderer: CityRenderer): () => void {
	const counts = {
		units: '0',
		tiers: '0',
		doors: '0',
		decks: '0',
		roofs: '0',
		cores: '0',
		ground: '0',
		draws: '0'
	};
	const folder = gui.addFolder('Metrics');
	const controllers = Object.keys(counts).map((key) =>
		folder.add(counts, key as keyof typeof counts).disable()
	);
	return () => {
		const snap = city.snapshot;
		const byKind = (kind: PortKind) => snap.ports.filter((port) => port.kind === kind).length;
		counts.units = String(snap.units.length);
		counts.tiers = String(snap.units.reduce((sum, unit) => sum + unit.tiers.length, 0));
		counts.doors = String(byKind('door'));
		counts.decks = String(byKind('deck'));
		counts.roofs = String(byKind('roof'));
		counts.cores = String(byKind('core'));
		counts.ground = String(paths.plan.ports.length);
		counts.draws = String(renderer.stats.drawCalls);
		for (const controller of controllers) controller.updateDisplay();
	};
}

function startFrames(
	renderer: CityRenderer,
	scene: CityScene,
	orbit: ReturnType<typeof mountOrbit>,
	panels: ReturnType<typeof mountViewportPanels>,
	updateMetrics: () => void,
	dispose: () => Promise<void>
): () => void {
	let frame = requestAnimationFrame(animate);
	return () => cancelAnimationFrame(frame);

	function animate(): void {
		if (!renderer.domElement.isConnected) return void dispose();
		try {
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

function mountOrbit(host: HTMLElement, renderer: CityRenderer) {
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
	function dispose(): void {
		observer.disconnect();
		controls.dispose();
	}
	return state;
}
