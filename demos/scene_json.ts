/**
 * Save & Load · A whole city fits into a few hundred bytes of inputs and comes back unchanged.
 *
 * - `save` keeps `scene.toJSON()` as text. Change anything, then press `load` to return.
 * - `round trip` restores a copy, saves it again and compares both texts.
 * - Finishes, styles and seed are inputs (A3). Streets, houses and facades are derived again.
 */
import {
	Buildings,
	City,
	type CityNode,
	CityScene,
	Flora,
	Grid,
	grammars,
	Paths,
	Terrain
} from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	seed: 21,
	title: 'Save & Load',
	camera: { position: [42, 36, 54], target: [0, 12, 0], far: 900 },
	stage: { fog: false }
});

const surfaces = { wall: { color: 0xd9b48c }, roof: { color: 0x8a4b3a } };
scene.add(
	new Terrain({ name: 'ground', size: 110, spacing: 2.5, relief: 8 }),
	new Grid({
		name: 'quarter',
		pattern: 'polygons',
		cellSize: 26,
		region: [
			[-28, -22],
			[28, -22],
			[28, 22],
			[-28, 22]
		],
		adapt: { terrain: 'height' }
	}),
	new Paths({ laneWidth: 4, maxWidth: 9 }),
	new City({ massing: { floorHeight: 3.4, minFloors: 3, maxFloors: 6 } }),
	new Buildings({ ...grammars.historic.resolve('berliner-gruenderzeit'), surfaces }),
	new Flora({ name: 'greening', trees: 0.5 })
);
renderer.gridStyle.visible = false;
renderer.terrainStyle.contours = 0.12;

/** Loading replaces all nodes, so every edit looks up the current one. */
function find<T extends CityNode>(type: abstract new (...args: never[]) => T): T | undefined {
	return scene.children.find((node): node is T => node instanceof type);
}

const styles = ['berliner-gruenderzeit', 'haussmann-boulevard', 'flemish-stepped-row'] as const;
const state = {
	seed: scene.seed,
	style: styles[0] as (typeof styles)[number],
	wall: surfaces.wall.color,
	maxFloors: 6,
	save,
	load,
	check,
	bytes: 0,
	status: ''
};
let saved = { text: '', style: state.style };

function save(): void {
	saved = { text: JSON.stringify(scene), style: state.style };
	state.bytes = saved.text.length;
	state.status = 'saved';
}

/** Moves the restored nodes into the running scene and takes over its seed. */
function load(): void {
	const copy = CityScene.fromJSON(JSON.parse(saved.text));
	const nodes = [...copy.children];
	copy.remove(...nodes);
	scene.remove(...scene.children);
	scene.setValues({ seed: copy.seed });
	scene.add(...nodes);
	readInputs();
	state.status = 'loaded';
}

/** Saving a restored copy must give the same text again. */
function check(): void {
	const text = JSON.stringify(scene);
	const copy = JSON.stringify(CityScene.fromJSON(JSON.parse(text)));
	state.status = copy === text ? 'round trip is lossless' : 'round trip differs';
}

/** Shows the loaded inputs in the panel. */
function readInputs(): void {
	state.seed = scene.seed;
	// JSON keeps the resolved parameters, not the name of the preset they came from.
	state.style = saved.style;
	state.maxFloors = find(City)?.massing?.maxFloors ?? state.maxFloors;
	state.wall = find(Buildings)?.surfaces.wall?.color ?? state.wall;
	for (const control of edits.controllers) control.updateDisplay();
}

/** Applies style and finish together, because a resolved style brings its own surfaces. */
function dress(): void {
	const wall = { color: state.wall };
	find(Buildings)?.setValues({
		...grammars.historic.resolve(state.style),
		surfaces: { ...surfaces, wall }
	});
}

function setFloors(maxFloors: number): void {
	find(City)?.setValues({ massing: { floorHeight: 3.4, minFloors: 3, maxFloors } });
}

const file = gui.addFolder('File');
file.add(state, 'save');
file.add(state, 'load');
file.add(state, 'check').name('round trip');
file.add(state, 'bytes').name('saved bytes').disable().listen();
file.add(state, 'status').disable().listen();

const edits = gui.addFolder('Edit, then load');
edits.addColor(state, 'wall').onChange(dress);
edits.add(state, 'style', styles).onChange(dress);
edits.add(state, 'maxFloors', 3, 12, 1).onFinishChange(setFloors);
edits.add(state, 'seed', 0, 999, 1).onFinishChange((seed: number) => scene.setValues({ seed }));

save();

export { dispose };
