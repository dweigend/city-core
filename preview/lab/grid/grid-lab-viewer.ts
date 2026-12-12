/** Mounts one WebGPU Grid inspection session in the playground's #viewport. */

import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import Stats from 'three/addons/libs/stats.module.js';
import * as THREE from 'three/webgpu';
import type { Grid } from '#lib';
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
	readonly scene: THREE.Scene;
	readonly panel: ReturnType<typeof mountPanels>;
	readonly camera: THREE.Camera;
	readonly canvas: HTMLCanvasElement;
}

/**
 * Displays the root grid and reports quad coverage for the given district path.
 * Export the returned disposer so the shell can await teardown before the next run.
 */
export async function createGridViewer(grid: Grid, quadKey: string): Promise<GridViewer> {
	const container = document.getElementById('viewport');
	if (!container) throw new Error('Missing playground viewport');
	const initial = inspectGrid(grid.mesh, quadKey);
	const renderer = await startRenderer(container);
	const scene = new THREE.Scene();
	scene.background = new THREE.Color(0x14232e);
	const orbit = mountCamera(container, renderer, initial.mesh);
	const panel = mountPanels(container, initial.metrics);
	const target = { scene, panel, camera: orbit.camera, canvas: renderer.domElement };
	const view = mountDrawing(target, grid, quadKey, initial);
	let disposal: Promise<void> | undefined;

	function dispose(): Promise<void> {
		if (disposal) return disposal;
		view.dispose();
		orbit.dispose();
		panel.gui.destroy();
		panel.stats.dom.remove();
		renderer.domElement.remove();
		disposal = renderer.dispose();
		return disposal;
	}

	await startFrames(renderer, scene, orbit, panel, dispose);
	return { gui: panel.gui, setFrames: view.setFrames, dispose };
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
	const stats = new Stats();
	stats.dom.style.position = 'absolute';
	container.append(stats.dom);
	const gui = new GUI({ container, title: 'Adaptive Grid', width: panelWidth });
	const metrics = { ...initial };
	const mesh = gui.addFolder('Mesh');
	mesh.add(metrics, 'cells').name('Cells').disable().listen();
	mesh.add(metrics, 'quads').name('Flexible quads').disable().listen();
	mesh.add(metrics, 'convex').name('Convex frames').disable().listen();
	mesh.add(metrics, 'junctions').name('T-junctions').disable().listen();
	mesh.add(metrics, 'reciprocal').name('Reciprocal twins').disable().listen();
	const live = { cell: '', drawCalls: 0, frameMs: 0 };
	const performance = gui.addFolder('Renderer').close();
	performance.add(live, 'drawCalls').name('Draw calls').disable().listen();
	performance.add(live, 'frameMs').name('Frame (ms)').decimals(2).disable().listen();
	gui.addFolder('Selection').add(live, 'cell').name('Cell').disable().listen();
	return { gui, stats, metrics, live };
}

function mountDrawing(target: DrawingTarget, grid: Grid, quadKey: string, initial: GridInspection) {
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
		const next = inspectGrid(grid.mesh, quadKey);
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
