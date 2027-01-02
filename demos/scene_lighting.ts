/**
 * Moving Light · The same two houses from morning to dusk, without touching the scene.
 *
 * - Both facades share four finishes. What differs is the relief that the sun brings out.
 * - `setSun` and `setStage` change uniforms only. Nothing here is part of the scene JSON.
 * - Start with a `mood`, then lower `elevation` until the shadows cross the street.
 */
import { Envelope, grammars, type Palette } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	seed: 42,
	title: 'Moving Light',
	camera: { position: [20, 15, 48], target: [0, 8.5, 0], far: 600 },
	stage: { toneMapping: 'agx' },
	ground: { color: 0xb8b2a6, size: 700 }
});

/** Finishes by surface role. Both mesh grammars know these roles. */
const finishes: Palette = {
	wall: { color: 0xd8c3a5, roughness: 0.9 },
	trim: { color: 0xefe6d6, roughness: 0.8 },
	roof: { color: 0x59636b, roughness: 0.7 },
	metal: { color: 0x3b4248, roughness: 0.4 }
};
const volume = { width: 17, height: 17, depth: 13 };

// A resolved plan brings its own surfaces, so the shared finishes come last.
const historic = new Envelope({
	name: 'historic',
	volume,
	floorHeight: 3.4,
	position: [-11.5, 0, 0],
	...grammars.historic.resolve('haussmann-boulevard'),
	surfaces: finishes
});
const industrial = new Envelope({
	name: 'industrial',
	volume,
	floorHeight: 3.4,
	position: [11.5, 0, 0],
	...grammars.industrial.resolve('ruhr-foundry'),
	surfaces: finishes
});
scene.add(historic, industrial);

/** Light of one moment. Angles in degrees, distances in meters. */
interface Mood {
	azimuth: number;
	elevation: number;
	sunColor: number;
	intensity: number;
	exposure: number;
	background: number;
	fog: boolean;
	fogFar: number;
}
const moods: Record<string, Mood> = {
	morning: {
		azimuth: 62,
		elevation: 24,
		sunColor: 0xffe2b8,
		intensity: 3.6,
		exposure: 1.15,
		background: 0xd6e0e6,
		fog: true,
		fogFar: 260
	},
	noon: {
		azimuth: 20,
		elevation: 62,
		sunColor: 0xfff8ec,
		intensity: 3.8,
		exposure: 1.1,
		background: 0xbcd3e4,
		fog: false,
		fogFar: 400
	},
	dusk: {
		azimuth: -68,
		elevation: 9,
		sunColor: 0xff9d5c,
		intensity: 4.2,
		exposure: 1.25,
		background: 0xe3a98a,
		fog: true,
		fogFar: 170
	}
};
const state = { mood: 'morning', wall: 0xd8c3a5, ...moods.morning };

/** Writes the whole stage. The sun accepts radians, and the fog takes its color from the sky. */
function light(): void {
	const { azimuth, elevation, sunColor: color, intensity } = state;
	const { exposure, background, fog, fogFar: far } = state;
	const radians = Math.PI / 180;
	renderer.setSun({ azimuth: azimuth * radians, elevation: elevation * radians, color, intensity });
	renderer.setStage({ exposure, background, fog: fog && { near: 45, far } });
}

/** Copies a mood into the panel and applies it. */
function setMood(name: string): void {
	Object.assign(state, moods[name]);
	for (const control of gui.controllersRecursive()) control.updateDisplay();
	light();
}

/** Recolors both houses at once. */
function paint(color: number): void {
	const surfaces = { ...finishes, wall: { ...finishes.wall, color } };
	historic.setValues({ surfaces });
	industrial.setValues({ surfaces });
}

gui.add(state, 'mood', Object.keys(moods)).onChange(setMood);
const sun = gui.addFolder('Sun');
sun.add(state, 'azimuth', -180, 180, 1).name('azimuth (°)').onChange(light);
sun.add(state, 'elevation', 2, 88, 1).name('elevation (°)').onChange(light);
sun.add(state, 'intensity', 0, 8, 0.1).onChange(light);
sun.addColor(state, 'sunColor').name('color').onChange(light);
const air = gui.addFolder('Stage');
air.add(state, 'exposure', 0.4, 2.5, 0.05).onChange(light);
air.addColor(state, 'background').onChange(light);
air.add(state, 'fog').onChange(light);
air.add(state, 'fogFar', 60, 400, 5).name('fog far (m)').onChange(light);
gui.addColor(state, 'wall').name('shared wall').onChange(paint);

light();

export { dispose };
