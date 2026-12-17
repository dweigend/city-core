/** Mounts the Skyways Core verification lab inside #viewport with live lil-gui controls. */

import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Color, DirectionalLight, PerspectiveCamera } from 'three/webgpu';
import { City, CityRenderer, type CityScene, Paths, Skyways, Terrain } from '#lib';
import {
	mobileWidth,
	mountViewportPanels,
	releaseOnce,
	startRenderer
} from '../../viewport-template.ts';
import { mountSkywaysControls, type SkywaysOrbit } from './skyways-controls.ts';

const viewport = { panel: 248, fov: 45, near: 2, far: 1800, sky: 0xeeebe4 };
const poses = {
	Overview: { eye: [145, 155, 170], target: [-6, 18, 0] },
	'Close-Up': { eye: [-18, 62, 42], target: [-72, 34, -14] },
	'Low Deck': { eye: [-34, 42, 22], target: [-74, 30, -14] }
} as const;
type Pose = keyof typeof poses;

/** Mounts a CityScene with Skyways inside #viewport. Export dispose from the editable script. */
export async function createSkywaysLab(scene: CityScene): Promise<{ dispose(): Promise<void> }> {
	const container = document.getElementById('viewport');
	if (!container) throw new Error('Missing #viewport');
	const city = scene.children.find((child): child is City => child instanceof City);
	const paths = scene.children.find((child): child is Paths => child instanceof Paths);
	const skyways = scene.children.find((child): child is Skyways => child instanceof Skyways);
	const terrain = scene.children.find((child): child is Terrain => child instanceof Terrain);
	if (!city || !paths || !skyways)
		throw new RangeError('Skyways lab needs sibling Paths, City, and Skyways');
	const renderer = new CityRenderer({ container });
	const host = await startRenderer(renderer, () => renderer.dispose());
	const panels = mountViewportPanels(host, 'Skyways Core', viewport.panel);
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
		const updateMetrics = mountSkywaysControls({
			gui: panels.gui,
			renderer,
			scene,
			skyways,
			city,
			paths,
			terrain,
			orbit
		});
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
	renderer.cityStyle.ports = false;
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

function mountOrbit(
	host: HTMLElement,
	renderer: CityRenderer
): SkywaysOrbit & {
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
	function dispose(): void {
		observer.disconnect();
		controls.dispose();
	}
	return state;
}
