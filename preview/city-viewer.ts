/** Shared base of the city labs: renderer, orbit with named views, panels, frames and teardown. */

import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { Color, PerspectiveCamera } from 'three/webgpu';
import { type CityNode, CityRenderer, type CityScene } from '#lib';
import {
	guardFrame,
	mobileWidth,
	mountViewportPanels,
	releaseOnce,
	startRenderer
} from './viewport-template.ts';

type Vector = readonly [x: number, y: number, z: number];

/** Camera position and orbit center in meters. */
export interface View {
	readonly eye: Vector;
	readonly target: Vector;
}

export interface CityViewerOptions {
	/** Heading of the control panel. */
	readonly title: string;
	/** Named views offered in the panel. The first one opens. */
	readonly views: Readonly<Record<string, View>>;
	/** Styles the renderer, adds controls and returns the work to run before every frame. */
	setup(renderer: CityRenderer, gui: GUI): (now: number) => void;
}

/** Handle exported by the editable script for its teardown. */
export interface CityViewer {
	dispose(): Promise<void>;
}

const look = { panel: 248, fov: 45, near: 2, far: 1800, sky: 0xeeebe4, contours: 0.12 };
/** Zoom that keeps the scene clear of the panel and the viewport edges. */
const fill = 0.92;
/** Keeps the camera above the ground. */
const lowestAngle = Math.PI / 2 - 0.025;

/** Mounts a scene in #viewport and draws it until its canvas or the run goes away. */
export async function mountCityViewer(
	scene: CityScene,
	{ title, views, setup }: CityViewerOptions
): Promise<CityViewer> {
	const container = document.getElementById('viewport');
	if (!container) throw new Error('Missing #viewport');
	const renderer = new CityRenderer({ container });
	const host = await startRenderer(renderer, () => renderer.dispose());
	const panels = mountViewportPanels(host, title, look.panel);
	const orbit = mountOrbit(host, renderer);
	let frame = 0;
	const dispose = releaseOnce(async () => {
		cancelAnimationFrame(frame);
		scene.pause();
		orbit.dispose();
		panels.dispose();
		await renderer.dispose();
	});
	try {
		styleRenderer(renderer);
		addViews(panels.gui, orbit, views);
		const update = setup(renderer, panels.gui);
		const draw = guardFrame((now) => {
			update(now);
			orbit.controls.update();
			renderer.render(scene, orbit.camera);
			panels.stats.update();
		});
		const animate = (now: number): void => {
			if (!renderer.domElement.isConnected) return void dispose();
			frame = requestAnimationFrame(animate);
			draw(now);
		};
		frame = requestAnimationFrame(animate);
		return { dispose };
	} catch (error) {
		await dispose();
		throw error;
	}
}

/** Returns the scene's first direct child of a layer class. Throws when the lab needs it. */
export function requireLayer<Layer extends CityNode>(
	scene: CityScene,
	layer: new (...options: never[]) => Layer
): Layer {
	const node = scene.children.find((child): child is Layer => child instanceof layer);
	if (!node) throw new RangeError(`This lab needs a ${layer.name} in the scene`);
	return node;
}

function styleRenderer(renderer: CityRenderer): void {
	renderer.gridStyle.visible = false;
	renderer.spaceStyle.visible = false;
	renderer.terrainStyle.contours = look.contours;
	renderer.threeScene.fog = null;
	renderer.threeScene.background = new Color(look.sky);
}

function addViews(
	gui: GUI,
	{ camera, controls }: ReturnType<typeof mountOrbit>,
	views: CityViewerOptions['views']
): void {
	const names = Object.keys(views);
	const state = { view: names[0] };
	function place(): void {
		const { eye, target } = views[state.view];
		camera.position.set(...eye);
		controls.target.set(...target);
		controls.update();
	}
	gui.add(state, 'view', names).name('View').onChange(place);
	place();
}

function mountOrbit(host: HTMLElement, renderer: CityRenderer) {
	const camera = new PerspectiveCamera(look.fov, 1, look.near, look.far);
	const controls = new OrbitControls(camera, renderer.domElement);
	controls.maxPolarAngle = lowestAngle;
	controls.enableDamping = true;
	controls.zoomToCursor = true;
	const observer = new ResizeObserver(() => fitView(host, renderer, camera));
	observer.observe(host);
	fitView(host, renderer, camera);
	function dispose(): void {
		observer.disconnect();
		controls.dispose();
	}
	return { camera, controls, dispose };
}

/** Centers the scene in the area beside the panel. */
function fitView(host: HTMLElement, renderer: CityRenderer, camera: PerspectiveCamera): void {
	const width = Math.max(1, host.clientWidth);
	const height = Math.max(1, host.clientHeight);
	const panel = window.innerWidth > mobileWidth ? Math.min(look.panel, width / 3) : 0;
	const available = Math.max(1, width - panel);
	camera.zoom = fill * Math.min(1, available / height);
	camera.setViewOffset(available, height, 0, 0, width, height);
	renderer.setSize(width, height);
}
