/** Frames the grid in the split viewport and projects pointer events onto its ground plane. */

import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as THREE from 'three/webgpu';
import { type GridMesh, locateCell } from '#lib';
import { mobileWidth } from '../../viewport-template.ts';

interface GridCamera {
	/** Orthographic camera fitted once to the initial district bounds. */
	readonly camera: THREE.OrthographicCamera;
	/** Advances damped orbit navigation before rendering. */
	update(): void;
	/** Disconnects the resize observer and canvas controls. */
	dispose(): void;
}

interface PickTarget {
	/** Current snapshot backing the drawing. */
	snapshot(): GridMesh;
	/** Displays the hovered and pinned cell indices, using -1 for no hit. */
	highlight(hover: number, selection: number): void;
}

interface GridPicker {
	/** Clears both cell indices after a structural edit. */
	reset(): void;
	/** Removes all pointer listeners from the canvas. */
	dispose(): void;
}

/** Space reserved for the control panel in CSS pixels. */
export const panelWidth = 218;

/** Mounts orbit controls on the renderer canvas. Splitter resizes preserve camera navigation. */
export function mountCamera(
	container: HTMLElement,
	renderer: THREE.WebGPURenderer,
	mesh: GridMesh
): GridCamera {
	const bounds = new THREE.Box3().setFromArray(mesh.position);
	const span = bounds.getSize(new THREE.Vector3());
	const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, fit.near, fit.far);
	const controls = new OrbitControls(camera, renderer.domElement);
	controls.maxPolarAngle = Math.PI / 2 - fit.polarMargin;
	controls.enableDamping = true;
	controls.zoomToCursor = true;
	bounds.getCenter(controls.target);
	camera.position.set(0, span.length(), span.length() * fit.slope).add(controls.target);
	controls.update();

	const resize = () => resizeViewport(container, renderer, camera, span);
	const observer = new ResizeObserver(resize);
	observer.observe(container);
	resize();
	function dispose(): void {
		observer.disconnect();
		controls.dispose();
	}
	return { camera, update: () => controls.update(), dispose };
}

/** Binds click-to-pin and hover to the canvas. Drag gestures belong to OrbitControls. */
export function mountPicker(
	canvas: HTMLCanvasElement,
	camera: THREE.Camera,
	target: PickTarget
): GridPicker {
	const events = new AbortController();
	const options = { signal: events.signal };
	const taps = trackTaps();
	const pick = groundPicker(canvas, camera, target.snapshot);
	let hover = -1;
	let selection = -1;
	function move(event?: PointerEvent): void {
		if (event) taps.move(event);
		const cell = event && !event.buttons ? pick(event) : -1;
		if (cell === hover) return;
		hover = cell;
		target.highlight(hover, selection);
	}
	function select(event: PointerEvent): void {
		if (!taps.release(event)) return;
		const cell = pick(event);
		selection = cell === selection ? -1 : cell;
		target.highlight(hover, selection);
	}
	function reset(): void {
		hover = selection = -1;
		target.highlight(hover, selection);
	}
	canvas.addEventListener('pointerdown', taps.press, options);
	canvas.addEventListener('pointercancel', taps.cancel, options);
	canvas.addEventListener('pointermove', move, options);
	canvas.addEventListener('pointerleave', () => move(), options);
	canvas.addEventListener('pointerup', select, options);
	return { reset, dispose: () => events.abort() };
}

const fit = {
	near: 0.1,
	far: 5000,
	maxPanelShare: 1 / 3,
	margin: 1.12,
	slope: 0.18,
	polarMargin: 0.08
};
const clickRadius = 4;
const touchRadius = 12;

function trackTaps() {
	const active = new Set<number>();
	let start: PointerEvent | undefined;

	function press(event: PointerEvent): void {
		active.add(event.pointerId);
		// Once a second pointer joins, neither release can select a cell.
		start = active.size === 1 && event.button === 0 ? event : undefined;
	}

	function move(event: PointerEvent): void {
		if (!start || start.pointerId !== event.pointerId) return;
		const radius = start.pointerType === 'touch' ? touchRadius : clickRadius;
		if (Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) > radius)
			start = undefined;
	}

	function cancel(event: PointerEvent): void {
		active.delete(event.pointerId);
		if (start?.pointerId === event.pointerId) start = undefined;
	}

	function release(event: PointerEvent): boolean {
		move(event);
		const tap = start?.pointerId === event.pointerId && event.button === 0;
		cancel(event);
		return tap;
	}
	return { press, move, cancel, release };
}

function groundPicker(canvas: HTMLCanvasElement, camera: THREE.Camera, snapshot: () => GridMesh) {
	const pointer = new THREE.Vector2();
	const ray = new THREE.Raycaster();
	const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0));
	const point = new THREE.Vector3();
	return (event: PointerEvent): number => {
		pointer.x = (2 * event.offsetX) / canvas.clientWidth - 1;
		pointer.y = 1 - (2 * event.offsetY) / canvas.clientHeight;
		ray.setFromCamera(pointer, camera);
		if (!ray.ray.intersectPlane(ground, point)) return -1;
		return locateCell(snapshot(), point.x, point.z);
	};
}

function resizeViewport(
	container: HTMLElement,
	renderer: THREE.WebGPURenderer,
	camera: THREE.OrthographicCamera,
	span: THREE.Vector3
): void {
	const width = Math.max(1, container.clientWidth);
	const height = Math.max(1, container.clientHeight);
	const mobile = window.matchMedia(`(max-width: ${mobileWidth}px)`).matches;
	const reserved = mobile ? 0 : Math.min(panelWidth, width * fit.maxPanelShare);
	const scale = fit.margin * Math.max(span.x / (width - reserved), span.z / height);
	camera.left = ((reserved - width) * scale) / 2;
	camera.right = ((reserved + width) * scale) / 2;
	camera.top = (height * scale) / 2;
	camera.bottom = -camera.top;
	camera.updateProjectionMatrix();
	renderer.setSize(width, height);
}
