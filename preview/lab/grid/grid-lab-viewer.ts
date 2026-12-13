/** Mounts one WebGPU Grid inspection session in the playground's #viewport. */

import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import * as THREE from 'three/webgpu';
import type { Grid } from '#lib';
import { frameTimeDecimals, mountViewportPanels } from '../../viewport-template.ts';
import { mountCamera, mountPicker, panelWidth } from './grid-lab-camera.ts';
import { drawGrid } from './grid-lab-drawing.ts';
import { type GridInspection, inspectGrid } from './grid-lab-inspector.ts';

interface GridViewer {
	/** Control panel for the editable scene script. */
	readonly gui: GUI;
	/** Shows or hides the local (u, v) frame layer without changing topology. */
	setFrames(visible: boolean): void;
	/** Stops rendering and releases listeners, panels and GPU resources once per run. */
	dispose(): Promise<void>;
}

interface DrawingTarget {
	inspect(): GridInspection;
	readonly scene: THREE.Scene;
	readonly panel: ReturnType<typeof mountPanels>;
	readonly camera: THREE.Camera;
	readonly canvas: HTMLCanvasElement;
}

const BACKGROUND_COLOR = 0x14232e;

/**
 * Displays a root grid and its single child, in mesh district order.
 * Export the returned disposer so the shell can await teardown before the next run.
 */
export async function createGridViewer(grid: Grid, child: Grid): Promise<GridViewer> {
	const container = document.getElementById('viewport');
	if (!container) throw new Error('Missing playground viewport');
	const inspect = () => inspectGrid(grid.mesh, [grid.pattern, child.pattern]);
	const initial = inspect();
	const renderer = await startRenderer(container);
	const scene = new THREE.Scene();
	scene.background = new THREE.Color(BACKGROUND_COLOR);
	const orbit = mountCamera(container, renderer, initial.mesh);
	const panel = mountPanels(container, initial.metrics);
	const target = { scene, panel, inspect, camera: orbit.camera, canvas: renderer.domElement };
	const view = mountDrawing(target, grid, initial);
	const dispose = releaseOnce(async () => {
		await renderer.setAnimationLoop(null);
		view.dispose();
		orbit.dispose();
		panel.dispose();
		renderer.domElement.remove();
		await renderer.dispose();
	});

	await startFrames(renderer, scene, orbit, panel, dispose);
	return { gui: panel.gui, setFrames: view.setFrames, dispose };
}

// Imported editor modules keep their exported disposer even after the blob URL is revoked.
function releaseOnce(release: (() => Promise<void>) | undefined): () => Promise<void> {
	let disposal: Promise<void> | undefined;
	return () => {
		disposal ??= release?.() ?? Promise.resolve();
		release = undefined;
		return disposal;
	};
}

function startFrames(
	renderer: THREE.WebGPURenderer,
	scene: THREE.Scene,
	orbit: ReturnType<typeof mountCamera>,
	panel: ReturnType<typeof mountPanels>,
	dispose: () => Promise<void>
): Promise<void> {
	let previous = performance.now();
	return renderer.setAnimationLoop((now) => {
		// If an editor import throws before exporting dispose, the runner clears the host.
		if (!renderer.domElement.isConnected) return void dispose();
		orbit.update();
		renderer.render(scene, orbit.camera);
		panel.live.drawCalls = renderer.info.render.drawCalls;
		panel.live.frameMs = now - previous;
		previous = now;
		panel.stats.update();
	});
}

async function startRenderer(container: HTMLElement): Promise<THREE.WebGPURenderer> {
	const renderer = new THREE.WebGPURenderer({ antialias: true });
	container.append(renderer.domElement);
	try {
		await renderer.init();
		if (!renderer.domElement.isConnected) throw new DOMException('Run stopped', 'AbortError');
		if (!(renderer.backend instanceof THREE.WebGPUBackend)) throw new Error('WebGPU is required');
		return renderer;
	} catch (error) {
		renderer.domElement.remove();
		await renderer.dispose().catch(() => {
			// A rejected initialization also rejects disposal. Preserve the original error.
		});
		throw error;
	}
}

function mountPanels(container: HTMLElement, initial: GridInspection['metrics']) {
	const panels = mountViewportPanels(container, 'Adaptive Grid', panelWidth);
	const { gui } = panels;
	const metrics = { ...initial };
	const mesh = gui.addFolder('Mesh');
	mesh.add(metrics, 'cells').name('Cells').disable().listen();
	mesh.add(metrics, 'quads').name('Flexible quads').disable().listen();
	mesh.add(metrics, 'convex').name('Convex cells').disable().listen();
	mesh.add(metrics, 'junctions').name('T-junctions').disable().listen();
	mesh.add(metrics, 'reciprocal').name('Reciprocal twins').disable().listen();
	const live = { cell: '', drawCalls: 0, frameMs: 0 };
	const performance = gui.addFolder('Renderer').close();
	performance.add(live, 'drawCalls').name('Draw calls').disable().listen();
	performance
		.add(live, 'frameMs')
		.name('Frame (ms)')
		.decimals(frameTimeDecimals)
		.disable()
		.listen();
	gui.addFolder('Selection').add(live, 'cell').name('Cell').disable().listen();
	return { ...panels, metrics, live };
}

function mountDrawing(target: DrawingTarget, grid: Grid, initial: GridInspection) {
	const { scene, panel, camera, canvas } = target;
	let mesh = initial.mesh;
	let frames = false;
	let drawing = drawGrid(scene, grid, initial, frames);
	const picker = mountPicker(canvas, camera, {
		snapshot: () => mesh,
		highlight(hover, selection) {
			drawing.highlight(hover, selection);
			panel.live.cell = mesh.cellKeys[selection < 0 ? hover : selection] ?? '';
		}
	});

	function rebuild(): void {
		const next = target.inspect();
		drawing.dispose();
		mesh = next.mesh;
		drawing = drawGrid(scene, grid, next, frames);
		picker.reset();
		Object.assign(panel.metrics, next.metrics);
	}
	grid.addEventListener('change', rebuild);

	function setFrames(visible: boolean): void {
		frames = visible;
		drawing.setFrames(visible);
	}
	function dispose(): void {
		grid.removeEventListener('change', rebuild);
		picker.dispose();
		drawing.dispose();
	}
	return { setFrames, dispose };
}
