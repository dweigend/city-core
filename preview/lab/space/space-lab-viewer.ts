/** Orbits a perspective camera around the Space lab and reports its cells, seams and frame cost. */

import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { PerspectiveCamera } from 'three/webgpu';
import type { CityRenderer, CityScene, Space, SpaceComplex } from '#lib';
import {
	frameTimeDecimals,
	mountViewportPanels,
	releaseOnce,
	startRenderer
} from '../../viewport-template.ts';

interface SpaceViewer {
	/** Shared lil-gui panel for the running script. */
	readonly gui: GUI;
	/** Cancels frames and releases the panels, orbit, observer and renderer once. */
	dispose(): Promise<void>;
}

/** Panel width in CSS pixels, field of view in degrees and camera pose and clip range in meters. */
const viewport = {
	title: 'Space · City Core',
	panel: 236,
	fieldOfView: 40,
	near: 0.5,
	far: 3000,
	position: [150, 125, 175],
	target: [0, 12, 0]
} as const;

/**
 * Starts the renderer in #viewport (WebGPU, or its WebGL2 fallback) and draws the scene every
 * frame. Export the returned dispose from the editor so each run tears down before the next.
 */
export async function mountSpaceViewer(
	cityRenderer: CityRenderer,
	cityScene: CityScene,
	space: Space
): Promise<SpaceViewer> {
	const container = await startRenderer(cityRenderer, () => cityRenderer.dispose());
	const panels = mountViewportPanels(container, viewport.title, viewport.panel);
	const orbit = mountOrbit(container, cityRenderer);
	const metrics = watchMetrics(panels.gui.addFolder('Metrics'), space);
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
		metrics.update(now - previous, cityRenderer.stats.drawCalls);
		orbit.controls.update();
		cityRenderer.render(cityScene, orbit.camera);
		previous = now;
		panels.stats.update();
	}
	let frame = requestAnimationFrame(render);
	return { gui: panels.gui, dispose };
}

/** Keeps the camera aspect and drawing surface in step with the splitter and window. */
function mountOrbit(container: HTMLElement, renderer: CityRenderer) {
	const camera = new PerspectiveCamera(viewport.fieldOfView, 1, viewport.near, viewport.far);
	camera.position.set(...viewport.position);
	const controls = new OrbitControls(camera, renderer.domElement);
	controls.enableDamping = true;
	controls.target.set(...viewport.target);
	function resize(): void {
		const width = Math.max(1, container.clientWidth);
		const height = Math.max(1, container.clientHeight);
		camera.aspect = width / height;
		camera.updateProjectionMatrix();
		renderer.setSize(width, height);
	}
	const observer = new ResizeObserver(resize);
	observer.observe(container);
	resize();
	return {
		camera,
		controls,
		dispose() {
			observer.disconnect();
			controls.dispose();
		}
	};
}

/**
 * Follows the snapshot by identity: the first read of a new complex times the derivation,
 * so the renderer reuses it in the same frame. The readouts go with their GUI.
 */
function watchMetrics(folder: GUI, space: Space) {
	const readout = { cells: 0, seamTwins: 0, deriveMs: 0, drawCalls: 0, frameMs: 0 };
	folder.add(readout, 'cells').name('Cells').disable().listen();
	folder.add(readout, 'seamTwins').name('Seam twins').disable().listen();
	folder
		.add(readout, 'deriveMs')
		.name('Derive (ms)')
		.decimals(frameTimeDecimals)
		.disable()
		.listen();
	folder.add(readout, 'drawCalls').name('Draw calls').disable().listen();
	folder.add(readout, 'frameMs').name('Frame (ms)').decimals(frameTimeDecimals).disable().listen();
	let measured: SpaceComplex | undefined;
	return {
		update(frameMs: number, drawCalls: number): void {
			Object.assign(readout, { frameMs, drawCalls });
			const start = performance.now();
			const complex = space.complex;
			if (complex === measured) return;
			measured = complex;
			readout.deriveMs = performance.now() - start;
			readout.cells = complex.cellKeys.length;
			readout.seamTwins = complex.seamTwinCount;
		}
	};
}
