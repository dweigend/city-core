/**
 * River Crossings · One number decides whether a river city stays connected.
 *
 * - `bridgeSpan` is the longest central span that Paths may build. Zero allows no bridge at all.
 * - At 0 m the far bank is cut off, at 35 m a single narrow spot connects it, at 65 m three do.
 * - `unreachable` counts the landmasses without a dry route to the largest one.
 */
import { City, Grid, Paths, Terrain } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	seed: 1,
	title: 'River Crossings',
	camera: { position: [60, 185, 195], target: [0, 4, 6], far: 1400 },
	stage: { fog: false }
});

// A strong braided river varies in width, so each span budget fits a different set of crossings.
const river = new Terrain({
	name: 'river',
	size: 256,
	spacing: 4,
	relief: 22,
	runoff: 1,
	riverPattern: 'braided',
	sinuosity: 0.72
});

// `clip` drops every flooded cell. What remains are dry banks that only bridges can join.
const grid = new Grid({
	name: 'city',
	pattern: 'quad',
	cellSize: 36,
	region: [
		[-100, -84],
		[100, -84],
		[100, 84],
		[-100, 84]
	],
	adapt: { terrain: 'height', shore: 'clip' }
});
const paths = new Paths({ bridgeSpan: 35 });
const city = new City({ massing: { minFloors: 2, maxFloors: 7 } });
scene.add(river, grid, paths, city);

renderer.gridStyle.visible = false;
renderer.terrainStyle.contours = 0.12;
renderer.pathsStyle.colorMode = 'heat';

/** Inputs of the panel and live results of the plan. Spans and lengths are in meters. */
const state = {
	bridgeSpan: paths.bridgeSpan,
	maxGrade: paths.maxGrade,
	get bridges() {
		return paths.plan.bridges.length;
	},
	get unreachable() {
		return paths.plan.unreachable;
	},
	get verdict() {
		return paths.plan.unreachable ? 'city is split' : 'city is connected';
	}
};

gui
	.add(state, 'bridgeSpan', { '0 m · no bridges': 0, '35 m · short': 35, '65 m · long': 65 })
	.onChange((bridgeSpan: number) => paths.setValues({ bridgeSpan }));
gui.add(state, 'verdict').disable().listen();
gui.add(state, 'bridges').disable().listen();
gui.add(state, 'unreachable').disable().listen();

const more = gui.addFolder('Other rivers');
more
	.add({ seed: scene.seed }, 'seed', 0, 99, 1)
	.onFinishChange((seed: number) => scene.setValues({ seed }));
// A steeper limit lets ramps climb higher banks.
more
	.add(state, 'maxGrade', 0.04, 0.16, 0.01)
	.onFinishChange((maxGrade: number) => paths.setValues({ maxGrade }));

const view = gui.addFolder('View');
view.add(renderer.pathsStyle, 'colorMode', ['heat', 'ribbon', 'class', 'profile']);
view.add(renderer.cityStyle, 'visible').name('buildings');
view.add(renderer.gridStyle, 'visible').name('grid');

export { dispose };
