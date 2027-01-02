/**
 * Massing & Ports · City derives stepped buildings and the places where others may dock.
 *
 * - `Massing` edits the stories. Setbacks step tall houses back and leave terraces.
 * - Every plate marks one port: doors, terrace decks and roofs on houses, ground ports on streets.
 * - Skyways connect to these ports by key and never read the building geometry.
 */
import { City, Grid, Paths, type PortKind, Terrain } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	seed: 42,
	title: 'Massing & Ports',
	camera: { position: [62, 122, 148], target: [0, 6, 4], far: 1200 },
	stage: { fog: false }
});

const terrain = new Terrain({
	name: 'valley',
	size: 220,
	spacing: 4,
	relief: 22,
	runoff: 0.65,
	riverPattern: 'bend',
	sinuosity: 0.72
});
const grid = new Grid({
	name: 'harbor',
	pattern: 'polygons',
	cellSize: 32,
	region: [
		[-90, -76],
		[90, -76],
		[90, 76],
		[-90, 76]
	],
	adapt: { terrain: 'height', shore: 'clip' }
});
const paths = new Paths({ laneWidth: 3.6, maxWidth: 10, quayWidth: 7 });
const city = new City({ massing: { floorHeight: 4, minFloors: 2, maxFloors: 14, setbacks: true } });
scene.add(terrain, grid, paths, city);

renderer.gridStyle.visible = false;
renderer.terrainStyle.contours = 0.12;
renderer.cityStyle.ports = true;

const massing = { floorHeight: 4, minFloors: 2, maxFloors: 14, setbacks: true };

/** A massing patch replaces the whole record, so it always carries every field. */
function applyMassing(): void {
	massing.maxFloors = Math.max(massing.minFloors, massing.maxFloors);
	highest.updateDisplay();
	city.setValues({ massing: { ...massing } });
}

gui
	.add({ seed: scene.seed }, 'seed', 0, 999, 1)
	.onFinishChange((seed: number) => scene.setValues({ seed }));
const shape = gui.addFolder('Massing');
shape.add(massing, 'minFloors', 1, 12, 1).onChange(applyMassing);
const highest = shape.add(massing, 'maxFloors', 1, 24, 1).onChange(applyMassing);
shape.add(massing, 'floorHeight', 3, 6, 0.25).onChange(applyMassing);
shape.add(massing, 'setbacks').onChange(applyMassing);

const view = gui.addFolder('View');
view.add(renderer.cityStyle, 'ports');
view.add(renderer.cityStyle, 'visible').name('city');
view.add(renderer.gridStyle, 'visible').name('grid');

/** Ports of one kind on all houses. */
function countPorts(kind: PortKind): number {
	return city.snapshot.ports.filter((port) => port.kind === kind).length;
}

/** Derived counts. The snapshot is cached until an input changes. */
const counts = {
	get buildings() {
		return city.snapshot.units.length;
	},
	get tiers() {
		return city.snapshot.units.reduce((sum, unit) => sum + unit.tiers.length, 0);
	},
	get doors() {
		return countPorts('door');
	},
	get decks() {
		return countPorts('deck');
	},
	get roofs() {
		return countPorts('roof');
	},
	get cores() {
		return countPorts('core');
	},
	get ground() {
		return paths.plan.ports.length;
	}
};
const readout = gui.addFolder('Derived');
for (const key of Object.keys(counts) as (keyof typeof counts)[]) {
	readout.add(counts, key).disable().listen();
}

export { dispose };
