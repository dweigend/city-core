/**
 * River Landscape · A seeded watershed with terraces, a river that wanders, and a grid that follows.
 *
 * - `Landscape` shapes valley and river. Structural sliders apply on release.
 * - `play` runs the scene clock: with `mobility` above zero the river migrates across its plain.
 * - `Grid` shows how one district tree adapts: draped on the ground, pulled to or cut at the shore.
 */
import { Grid, type GridAdaptOptions, type RiverPattern, Terrain } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	seed: 42,
	tickMs: 160,
	title: 'River Landscape',
	camera: { position: [235, 330, 400], target: [0, 10, 20], near: 1, far: 3000 },
	stage: { fog: false }
});

const terrain = new Terrain({
	name: 'watershed',
	size: 512,
	spacing: 2,
	relief: 72,
	terraces: 0.36,
	roughness: 0.55,
	runoff: 0.68,
	sinuosity: 0.83,
	mobility: 0.8,
	sea: 3
});

// Both districts share the seam at x = 0. Their addresses stay fixed while the river moves.
const grid = new Grid({
	name: 'town',
	region: [
		[-176, -150],
		[176, -150],
		[176, 150],
		[-176, 150]
	]
});
grid.add(
	new Grid({
		name: 'west',
		cellSize: 16,
		region: [
			[-176, -150],
			[0, -150],
			[0, 150],
			[-176, 150]
		]
	}),
	new Grid({
		name: 'east',
		pattern: 'quad',
		cellSize: 30,
		organic: 0.55,
		region: [
			[0, -150],
			[176, -150],
			[176, 150],
			[0, 150]
		]
	})
);
scene.add(terrain, grid);

const landscape = gui.addFolder('Landscape');
landscape
	.add({ seed: scene.seed }, 'seed', 0, 9999, 1)
	.onFinishChange((seed: number) => scene.setValues({ seed }));
landscape
	.add({ river: terrain.riverPattern }, 'river', ['auto', 'meander', 'bend', 'braided', 'straight'])
	.onChange((riverPattern: RiverPattern) => terrain.setValues({ riverPattern }));
/** Lengths in meters, all other values are fractions. */
const ranges = {
	relief: [0, 140, 1],
	terraces: [0, 1, 0.01],
	roughness: [0, 1, 0.01],
	runoff: [0, 1, 0.01],
	sinuosity: [0, 1, 0.01],
	mobility: [0, 1, 0.01],
	sea: [-10, 40, 0.5]
} as const;
for (const key of Object.keys(ranges) as (keyof typeof ranges)[]) {
	landscape
		.add({ [key]: terrain[key] ?? 0 }, key, ...ranges[key])
		.onFinishChange((value: number) => terrain.setValues({ [key]: value }));
}

const clock = gui.addFolder('Clock');
clock.add(scene, 'step').disable().listen();
clock.add(scene, 'play');
clock.add(scene, 'pause');
clock.add(scene, 'reset');

const adapt: { terrain: 'height'; shore: GridAdaptOptions['shore']; maxGrade: number } = {
	terrain: 'height',
	shore: 'clip',
	maxGrade: 0.35
};
/** Replaces the adaptation as a whole. Corners above `maxGrade` move off steep slopes. */
function applyAdapt(): void {
	grid.setValues({ adapt: { ...adapt } });
}
applyAdapt();
const gridPanel = gui.addFolder('Grid');
gridPanel.add(renderer.gridStyle, 'visible');
gridPanel.add(adapt, 'shore', ['none', 'morph', 'clip']).onChange(applyAdapt);
gridPanel.add(adapt, 'maxGrade', 0.15, 0.6, 0.01).onFinishChange(applyAdapt);
gridPanel.add(renderer.gridStyle, 'opacity', 0, 1, 0.05);

renderer.terrainStyle.contours = 0.45;
const surface = gui.addFolder('Surface');
surface.add(renderer.terrainStyle, 'contours', 0, 1, 0.05);
surface.add(renderer.terrainStyle, 'wireframe');

export { dispose };
