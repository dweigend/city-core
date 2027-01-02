/**
 * Valley City · One seed grows a river valley with two districts, streets, buildings and skyways.
 *
 * - Drag `seed` or press `reroll` for another valley.
 * - `Layers` switches each layer off. This only changes the picture, never the scene.
 * - `logJSON` prints the saved scene. It holds the inputs below and no derived data (A3).
 */
import { City, Grid, Paths, type Ring, Skyways, Terrain } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	seed: 42,
	title: 'Valley City',
	camera: { position: [135, 115, 155], target: [0, 12, 0], far: 1400 },
	stage: { fog: false }
});

// The river bends through the middle and floods everything below `sea`. Lengths are in meters.
const terrain = new Terrain({
	name: 'valley',
	size: 256,
	spacing: 4,
	relief: 26,
	sea: 3.5,
	runoff: 0.65,
	riverPattern: 'bend',
	sinuosity: 0.72
});

/** Ground outline of a district between two x coordinates. */
function district(west: number, east: number): Ring {
	return [
		[west, -84],
		[east, -84],
		[east, 84],
		[west, 84]
	];
}

// The parent grid follows the ground and stops at the shore. Both districts inherit that.
const grid = new Grid({
	name: 'city',
	region: district(-100, 100),
	adapt: { terrain: 'height', shore: 'clip' }
});
grid.add(
	new Grid({ name: 'west', pattern: 'quad', cellSize: 36, region: district(-100, 0) }),
	new Grid({ name: 'east', pattern: 'polygons', cellSize: 36, region: district(0, 100) })
);

// Streets follow the cell edges and cross the river where a bridge fits.
const paths = new Paths({ laneWidth: 3.2, maxWidth: 10, quayWidth: 7, bridgeSpan: 60 });
const city = new City({ massing: { floorHeight: 4, minFloors: 2, maxFloors: 12, setbacks: true } });

// Three patterns share the limits of the parent layer: a main axis, a spiral and tagged links.
const skyways = new Skyways({ maxGrade: 0.06, headroom: 2.6, width: 2.4 });
skyways.add(
	new Skyways({ name: 'spine', pattern: 'spine', spineLevel: 2 }),
	new Skyways({ name: 'spiral', pattern: 'spiral' }),
	new Skyways({
		name: 'tags',
		pattern: 'tags',
		tagRule: { from: '*', to: '*', skyDeck: true },
		maxLinks: 12
	})
);

scene.add(terrain, grid, paths, city, skyways);

renderer.gridStyle.visible = false;
renderer.skywaysStyle.cores = false;
renderer.terrainStyle.contours = 0.12;

const state = {
	seed: scene.seed,
	reroll: () => scene.reroll(),
	logJSON: () => console.log(JSON.stringify(scene.toJSON(), null, 2))
};
// A new seed derives every layer again, so it waits for the end of the drag.
gui
	.add(state, 'seed', 0, 0xffffffff, 1)
	.listen()
	.onFinishChange((seed: number) => scene.setValues({ seed }));
gui.add(state, 'reroll');
gui.add(state, 'logJSON');
scene.addEventListener('change', () => {
	state.seed = scene.seed;
});

const layers = gui.addFolder('Layers');
layers.add(renderer.terrainStyle, 'visible').name('terrain');
layers.add(renderer.terrainStyle, 'contours', 0, 1, 0.05);
layers.add(renderer.gridStyle, 'visible').name('grid');
layers.add(renderer.pathsStyle, 'visible').name('paths');
layers.add(renderer.cityStyle, 'visible').name('city');
layers.add(renderer.skywaysStyle, 'visible').name('skyways');
layers.add(renderer.skywaysStyle, 'cores').name('skyway cores');

export { dispose };
