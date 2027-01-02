/** Builds the viewport camera and matte floor, and centers the picture beside the desktop panel. */

import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import * as THREE from 'three/webgpu';
import type { CityRenderer, Vec3 } from '#lib';

/** Initial orbit pose and lens of the viewport camera. */
export interface CameraOptions {
	/** Eye position in meters. */
	readonly position?: Vec3;
	/** Orbit center in meters. */
	readonly target?: Vec3;
	/** Vertical field of view in degrees. */
	readonly fov?: number;
	/** Near clipping distance in meters. */
	readonly near?: number;
	/** Far clipping distance in meters. */
	readonly far?: number;
}

/** Look and placement of the matte floor. */
export interface GroundOptions {
	/** Floor color, as an RGB integer. */
	readonly color?: number;
	/** Edge length in meters. */
	readonly size?: number;
	/** Height of the surface in meters. */
	readonly y?: number;
}

/** Maximum mobile viewport width in CSS pixels, shared with the grid camera. */
export const mobileWidth = 820;

/** Initial pose in meters, vertical field of view in degrees and clipping range in meters. */
export const defaults = {
	cameraPosition: [58, 48, 58],
	target: [0, 0, 0],
	fieldOfView: 45,
	near: 0.1,
	far: 400
} as const;

/** Matte floor inputs used for omitted fields. */
export const groundDefaults = { color: 0xb9bcc0, size: 400, y: 0 } as const;

/** Creates the perspective camera and its damped orbit controls. The caller disposes the controls. */
export function buildCamera(renderer: CityRenderer, options: CameraOptions = {}) {
	const { near = defaults.near, far = defaults.far, fov = defaults.fieldOfView } = options;
	const camera = new THREE.PerspectiveCamera(fov, 1, near, far);
	camera.position.set(...(options.position ?? defaults.cameraPosition));
	const target = new THREE.Vector3(...(options.target ?? defaults.target));
	// The controls attach listeners, so invalid options must throw before this line.
	const controls = new OrbitControls(camera, renderer.domElement);
	controls.enableDamping = true;
	controls.target.copy(target);
	return { camera, controls };
}

/** Adds a shadow-receiving floor to the stage. The returned function removes and disposes it. */
export function buildGround(renderer: CityRenderer, options: true | GroundOptions): () => void {
	const { color, size, y } = { ...groundDefaults, ...(options === true ? {} : options) };
	const geometry = new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2);
	const material = new THREE.MeshStandardNodeMaterial({ color, roughness: 1, metalness: 0 });
	const floor = new THREE.Mesh(geometry, material);
	floor.position.y = y;
	floor.receiveShadow = true;
	renderer.threeScene.add(floor);
	return () => {
		floor.removeFromParent();
		geometry.dispose();
		material.dispose();
	};
}

/** Parts of a viewport that follow the size of its container and panel. */
export interface ViewportFrame {
	readonly renderer: CityRenderer;
	readonly camera: THREE.PerspectiveCamera;
	readonly gui: GUI;
}

/**
 * Fits the canvas and camera to the container and keeps the picture clear of the open panel.
 *
 * @param request - Asks for a new frame after every change.
 * @returns Function that disconnects both observers.
 */
export function watchViewportSize(
	container: HTMLElement,
	{ renderer, camera, gui }: ViewportFrame,
	request: () => void
): () => void {
	const center = centerBesidePanel(camera, container, gui.domElement);
	function frame(): void {
		center();
		request();
	}
	function resize(): void {
		const { clientWidth: width, clientHeight: height } = container;
		camera.aspect = Math.max(1, width) / Math.max(1, height);
		camera.updateProjectionMatrix();
		renderer.setSize(width, height);
		frame();
	}
	// The editor splitter can resize the viewport without resizing the window.
	const observer = new ResizeObserver(resize);
	observer.observe(container);
	// Panel changes must not reach setSize(), which clears the canvas.
	const panel = new ResizeObserver(frame);
	panel.observe(gui.domElement);
	resize();
	return () => {
		observer.disconnect();
		panel.disconnect();
	};
}

/** Applies the current layout and subsequent breakpoint changes until the caller unsubscribes. */
export function watchMobileLayout(apply: (mobile: boolean) => void): () => void {
	const query = mobileQuery();
	const update = () => apply(query.matches);
	update();
	query.addEventListener('change', update);
	return () => query.removeEventListener('change', update);
}

/**
 * Returns an update that shifts the picture into the area left of an open desktop panel. It stands
 * back once a script sets its own view offset.
 */
function centerBesidePanel(
	camera: THREE.PerspectiveCamera,
	container: HTMLElement,
	panel: HTMLElement
): () => void {
	let applied = 0;
	return () => {
		const { view } = camera;
		if (view?.enabled && view.offsetX !== applied) return;
		const { clientWidth: width, clientHeight: height } = container;
		const covered = coveredWidth(width, panel);
		applied = covered / 2;
		if (covered && height) camera.setViewOffset(width, height, applied, 0, width, height);
		else camera.clearViewOffset();
	};
}

/** CSS pixels hidden by the panel, or zero when it is closed or the layout is mobile. */
function coveredWidth(width: number, panel: HTMLElement): number {
	if (mobileQuery().matches || panel.classList.contains('closed')) return 0;
	return Math.min(width / 2, panel.clientWidth);
}

function mobileQuery(): MediaQueryList {
	return window.matchMedia(`(max-width: ${mobileWidth}px)`);
}
