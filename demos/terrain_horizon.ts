/**
 * Endless Horizon · A flight over a landscape that the GPU streams in around the camera.
 *
 * - `horizon` is the streaming radius. Tiles arrive ahead of the flight and leave behind it.
 * - The scene stays finite: queries and JSON cover `size` only. Streaming belongs to the renderer.
 * - `jump` moves two kilometers ahead at once. Orbit with the mouse to change the heading.
 */
import { Terrain } from 'city-core';
import { createCityTemplate } from 'city-template';
import { Vector3 } from 'three/webgpu';

const radius = 1800;
const { scene, renderer, camera, controls, gui, dispose } = await createCityTemplate({
	seed: 42,
	title: 'Endless Horizon',
	horizon: radius,
	camera: { position: [0, 210, 420], target: [0, 40, 0], near: 1, far: 5000 },
	stage: { fog: { near: 700, far: 1750 } }
});

const terrain = new Terrain({
	name: 'uplands',
	size: 512,
	spacing: 2,
	relief: 90,
	terraces: 0.3,
	roughness: 0.6,
	runoff: 0.7,
	sinuosity: 0.8,
	sea: 3
});
scene.add(terrain);
renderer.terrainStyle.contours = 0.25;

const state = {
	flying: true,
	/** Ground speed in meters per second. */
	speed: 90,
	horizon: radius,
	jump: () => advance(2000),
	restart,
	/** Distance from the finite scene around the origin, in kilometers. */
	get distance() {
		return Math.round(Math.hypot(controls.target.x, controls.target.z) / 10) / 100;
	}
};

/** Moves camera and orbit target by the same step, so the mouse keeps working during the flight. */
function advance(meters: number): void {
	const step = camera.getWorldDirection(new Vector3()).setY(0).normalize().multiplyScalar(meters);
	camera.position.add(step);
	controls.target.add(step);
}

/** Returns to the finite scene at the origin and keeps the viewing direction. */
function restart(): void {
	const home = new Vector3(0, controls.target.y, 0).sub(controls.target);
	camera.position.add(home);
	controls.target.add(home);
}

/** Longest time step in seconds. A hidden tab must not turn into a jump. */
const longestStep = 0.1;
let previous = performance.now();

/** Flies on with every frame. The playground cancels pending frames when the script reruns. */
function fly(now: number): void {
	requestAnimationFrame(fly);
	const seconds = Math.min(longestStep, Math.max(0, now - previous) / 1000);
	previous = now;
	if (state.flying) advance(seconds * state.speed);
}
requestAnimationFrame(fly);

const flight = gui.addFolder('Flight');
flight.add(state, 'flying');
flight.add(state, 'speed', 0, 400, 10).name('speed (m/s)');
flight.add(state, 'jump').name('jump 2 km ahead');
flight.add(state, 'restart').name('back to origin');
flight.add(state, 'distance').name('distance (km)').disable().listen();

const streaming = gui.addFolder('Streaming');
streaming
	.add(state, 'horizon', 600, 2400, 100)
	.name('horizon (m)')
	.onFinishChange((horizon: number) => {
		renderer.horizon = horizon;
		// Fog hides the edge of the streamed ground at every radius.
		renderer.setStage({ fog: { near: horizon * 0.4, far: horizon * 0.97 } });
	});
streaming.add(renderer.terrainStyle, 'contours', 0, 1, 0.05);
streaming.add(renderer.terrainStyle, 'wireframe');

const landscape = gui.addFolder('Landscape');
landscape
	.add({ seed: scene.seed }, 'seed', 0, 999, 1)
	.onFinishChange((seed: number) => scene.setValues({ seed }));
landscape
	.add({ relief: terrain.relief }, 'relief', 0, 140, 5)
	.name('relief (m)')
	.onFinishChange((relief: number) => terrain.setValues({ relief }));

export { dispose };
