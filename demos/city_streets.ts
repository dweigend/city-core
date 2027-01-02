/**
 * River Streets · A car-free street network follows the cells of three districts.
 *
 * - `colorMode` shows the same streets as ribbons, walking demand, rank or slope class (A8).
 * - `Districts` swaps the cell patterns. Streets, squares and blocks follow on their own (A4).
 * - `Paths` edits the plan: wide streets take land from the blocks beside them.
 */
import { City, Grid, Paths, type Ring, Terrain } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	seed: 42,
	title: 'River Streets',
	camera: { position: [40, 255, 205], target: [0, 0, 6], far: 1400 },
	stage: { fog: false }
});

const terrain = new Terrain({
	name: 'valley',
	size: 256,
	spacing: 4,
	relief: 28,
	sea: 3.5,
	runoff: 0.65,
	riverPattern: 'bend',
	sinuosity: 0.72
});

/** Ground outline in meters between two x and two z coordinates. */
function area(west: number, east: number, north: number, south: number): Ring {
	return [
		[west, north],
		[east, north],
		[east, south],
		[west, south]
	];
}

// Neighboring districts share every corner on their common border, so streets run on across it.
const grid = new Grid({
	name: 'city',
	region: area(-112, 112, -96, 96),
	adapt: { terrain: 'height', shore: 'clip' }
});
const west = new Grid({
	name: 'west',
	pattern: 'quad',
	cellSize: 36,
	region: area(-112, -10, -96, 96)
});
const north = new Grid({
	name: 'north',
	pattern: 'voronoi',
	cellSize: 30,
	region: area(-10, 112, -96, 0)
});
const south = new Grid({
	name: 'south',
	pattern: 'polygons',
	cellSize: 36,
	region: area(-10, 112, 0, 96)
});
grid.add(west, north, south);

const paths = new Paths({ laneWidth: 3.2, maxWidth: 10, quayWidth: 7, bridgeSpan: 60 });
const city = new City();
scene.add(terrain, grid, paths, city);

renderer.gridStyle.visible = false;
renderer.terrainStyle.contours = 0.12;
renderer.cityStyle.blockHeight = 7;

gui
	.add({ seed: scene.seed }, 'seed', 0, 999, 1)
	.onFinishChange((seed: number) => scene.setValues({ seed }));
gui.add(renderer.pathsStyle, 'colorMode', ['ribbon', 'heat', 'class', 'profile']);

const patterns: readonly Grid['pattern'][] = [
	'square',
	'quad',
	'triangle',
	'hex',
	'bands',
	'contour',
	'voronoi',
	'polygons'
];
const districts = gui.addFolder('Districts');
for (const district of [west, north, south]) {
	districts
		.add({ pattern: district.pattern }, 'pattern', patterns)
		.name(district.name)
		.onChange((pattern) => district.setValues({ pattern }));
}
// `clip` drops flooded cells, `morph` pulls nearby corners to the waterline.
districts
	.add({ shore: 'clip' as 'clip' | 'morph' }, 'shore', ['clip', 'morph'])
	.onChange((shore) => grid.setValues({ adapt: { terrain: 'height', shore } }));

// The plan is derived again once per drag, so these sliders apply on release.
const plan = gui.addFolder('Paths');
const ranges = {
	laneWidth: [2, 6, 0.2],
	maxWidth: [6, 18, 0.5],
	quayWidth: [3, 16, 0.5],
	superblock: [0, 8, 0.5]
} as const;
for (const key of ['laneWidth', 'maxWidth', 'quayWidth', 'superblock'] as const) {
	plan
		.add({ [key]: paths[key] }, key, ...ranges[key])
		.onFinishChange((value: number) => paths.setValues({ [key]: value }));
}

const display = gui.addFolder('Display');
display.add(renderer.cityStyle, 'visible').name('blocks');
display.add(renderer.cityStyle, 'blockHeight', 0, 24, 0.5);
display.add(renderer.cityStyle, 'courtyards');
display.add(renderer.pathsStyle, 'halo', 0, 1, 0.05);
display.add(renderer.gridStyle, 'visible').name('grid');

/** Counts of the current plan. The layers cache it, so reading it every frame is free. */
const metrics = {
	get streets() {
		return paths.network.edges.filter((edge) => edge.open).length;
	},
	get closedLanes() {
		return paths.network.edges.filter((edge) => !edge.open).length;
	},
	get bridges() {
		return paths.plan.bridges.length;
	},
	get builtBlocks() {
		return city.snapshot.blocks.filter((block) => block.role === 'built').length;
	}
};
const readout = gui.addFolder('Plan');
for (const key of ['streets', 'closedLanes', 'bridges', 'builtBlocks'] as const) {
	readout.add(metrics, key).disable().listen();
}

export { dispose };
