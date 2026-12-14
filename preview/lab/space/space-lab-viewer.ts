/** Mounts the Space lab in #viewport and owns its renderer, orbit, frame loop and readouts. */

import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Box3, PerspectiveCamera, Sphere, Vector3 } from 'three/webgpu';
import {
	CityRenderer,
	type CityScene,
	type RenderStats,
	type Ring,
	Space,
	type SpaceComplex
} from '#lib';
import {
	mobileWidth,
	mountViewportPanels,
	releaseOnce,
	startRenderer
} from '../../viewport-template.ts';
import { addSpaceControls } from './space-lab-controls.ts';

/** Readouts shared with the lab panel for one running scene. */
export interface SpaceMetrics extends RenderStats {
	/** Number of packed cells. */
	readonly cells: number;
	/** Number of distinct portals between districts. */
	readonly seamTwins: number;
	/** Time spent deriving the current snapshot in milliseconds. */
	readonly deriveMs: number;
	/** Checks the cell budget and updates the readout before rendering. */
	derive(): void;
}

/** Panel width in CSS pixels, vertical field of view in degrees and camera pose and range in meters. */
const viewport = {
	title: 'Space · City Core',
	panel: 236,
	fieldOfView: 40,
	near: 0.5,
	far: 3000,
	direction: [150, 113, 175],
	/** Camera distance in bounding radii, leaving a margin at the default field of view. */
	orbitRadii: 3.2,
	/** Fallback bounding radius in meters when the scene starts without cells. */
	fallbackRadius: 60
} as const;

/** Returns a counterclockwise district ring from opposite XZ corners in meters. */
export function rect(minX: number, minZ: number, maxX: number, maxZ: number): Ring {
	return [
		[minX, minZ],
		[maxX, minZ],
		[maxX, maxZ],
		[minX, maxZ]
	];
}

/**
 * Draws the scene in #viewport with WebGPU or WebGL2. Export dispose from the editor to
 * stop frames, disconnect the observer and release the panels, orbit and renderer once.
 */
export async function createSpaceLab(
	scene: CityScene,
	title: string = viewport.title
): Promise<{ dispose(): Promise<void> }> {
	const space = scene.children.find((child) => child instanceof Space);
	if (!space) throw new RangeError('The scene needs a direct Space child');
	const container = document.getElementById('viewport');
	if (!container) throw new Error('Missing #viewport');
	const metrics = watchMetrics(space);
	const renderer = new CityRenderer({ container });
	const host = await startRenderer(renderer, () => renderer.dispose());
	const panels = mountViewportPanels(host, title, viewport.panel);
	const orbit = mountOrbit(host, renderer, space.complex);
	const dispose = releaseOnce(async () => {
		cancelAnimationFrame(frame);
		orbit.dispose();
		panels.dispose();
		scene.pause();
		await renderer.dispose();
	});
	addSpaceControls(panels.gui, scene, space, renderer.spaceStyle, metrics);
	function render(): void {
		if (!renderer.domElement.isConnected) return void dispose();
		metrics.derive();
		orbit.controls.update();
		renderer.render(scene, orbit.camera);
		Object.assign(metrics, renderer.stats);
		panels.stats.update();
		frame = requestAnimationFrame(render);
	}
	let frame = requestAnimationFrame(render);
	return { dispose };
}

/** Keeps the camera aspect and drawing surface in step with the splitter and window. */
function mountOrbit(container: HTMLElement, renderer: CityRenderer, complex: SpaceComplex) {
	const camera = new PerspectiveCamera(viewport.fieldOfView, 1, viewport.near, viewport.far);
	const bounds = complex.position.length
		? new Box3().setFromArray(complex.position).getBoundingSphere(new Sphere())
		: new Sphere(new Vector3(), viewport.fallbackRadius);
	const distance = viewport.orbitRadii * Math.max(1, bounds.radius);
	camera.position
		.set(...viewport.direction)
		.setLength(distance)
		.add(bounds.center);
	const controls = new OrbitControls(camera, renderer.domElement);
	controls.enableDamping = true;
	controls.target.copy(bounds.center);
	function resize(): void {
		const width = Math.max(1, container.clientWidth);
		const height = Math.max(1, container.clientHeight);
		const panel = window.innerWidth > mobileWidth ? viewport.panel : 0;
		const available = Math.max(1, width - panel);
		camera.zoom = Math.min(1, available / height);
		camera.setViewOffset(available, height, 0, 0, width, height);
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

/** Time the first read, including edits that must check the cell budget before the next frame. */
function watchMetrics(space: Space): SpaceMetrics {
	let measured: SpaceComplex | undefined;
	const metrics = { cells: 0, seamTwins: 0, deriveMs: 0, drawCalls: 0, frameMs: 0, derive };
	function derive(): void {
		const start = performance.now();
		const complex = space.complex;
		if (complex === measured) return;
		measured = complex;
		metrics.deriveMs = performance.now() - start;
		metrics.cells = complex.cellKeys.length;
		metrics.seamTwins = complex.seamTwinCount;
	}
	derive();
	return metrics;
}
