/**
 * City Square · Two local edits change one block and one street, and leave the city alone.
 *
 * - `plaza` clears the block in the middle. Every street keeps its route and width.
 * - `widen` sets the width of one street beside it. Only the two adjoining parcels are fitted again.
 * - The edits are independent inputs: one belongs to City, the other to Paths.
 */
import { City, type CityBlock, Grid, Paths, type Street, Terrain } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	seed: 7,
	title: 'City Square',
	camera: { position: [26, 118, 84], target: [0, 0, 4], far: 900 },
	stage: { fog: false }
});

const grid = new Grid({
	name: 'quarter',
	pattern: 'polygons',
	cellSize: 34,
	region: [
		[-90, -76],
		[90, -76],
		[90, 76],
		[-90, 76]
	]
});
const paths = new Paths({ laneWidth: 4, maxWidth: 9 });
const city = new City({ massing: { minFloors: 2, maxFloors: 4 } });
scene.add(new Terrain({ name: 'sheet', size: 220, spacing: 5 }), grid, paths, city);
renderer.gridStyle.visible = false;
renderer.terrainStyle.contours = 0;

/** Distance in meters from the origin to the mean corner of a block. */
function fromCenter({ ring }: CityBlock): number {
	const x = ring.reduce((sum, point) => sum + point[0], 0) / ring.length;
	const z = ring.reduce((sum, point) => sum + point[1], 0) / ring.length;
	return Math.hypot(x, z);
}

/** Streets of a block with a building on the other side, longest first. */
function builtFronts({ cell }: CityBlock): Street[] {
	const { blocks } = city.snapshot;
	const facing = paths.plan.fronts[cell].filter((street) => {
		return blocks[street.cell === cell ? street.other : street.cell]?.role === 'built';
	});
	return facing.sort((first, second) => second.length - first.length);
}

/** Built block with such a street, as close to the middle of the scene as possible. */
function findSite(): { readonly block: CityBlock; readonly street: Street } | undefined {
	const candidates = city.snapshot.blocks.filter((block) => {
		return block.role === 'built' && builtFronts(block).length > 0;
	});
	const [block] = candidates.sort((first, second) => fromCenter(first) - fromCenter(second));
	if (!block) return undefined;
	return { block, street: builtFronts(block)[0] };
}

let site = findSite();

const state = {
	plaza: true,
	widen: false,
	width: 20,
	reroll,
	get buildings() {
		return city.snapshot.units.length;
	},
	/** Blocks that the street edit fits again. */
	get refitted() {
		return paths.plan.cells.size;
	},
	/** Current width of the chosen street in meters. */
	get streetWidth() {
		const width = site && paths.plan.widths[site.street.index];
		return width ? Math.round((width.left + width.right) * 10) / 10 : 0;
	}
};

/** Replaces the block override as a whole. An empty record restores the original use. */
function applyPlaza(): void {
	city.setValues({ blocks: state.plaza && site ? { [site.block.key]: 'plaza' } : {} });
}

/** Replaces the street scope as a whole. Undefined returns to the planned width. */
function applyWidth(): void {
	const edges = site ? [site.street.key] : [];
	paths.setValues({ scope: state.widen ? { edges, width: state.width } : undefined });
}

/** Clears both edits, plans another quarter and applies them to its central block. */
function reroll(): void {
	city.setValues({ blocks: {} });
	paths.setValues({ scope: undefined });
	scene.reroll();
	site = findSite();
	applyPlaza();
	applyWidth();
}

gui.add(state, 'plaza').name('Block is a plaza').onChange(applyPlaza);
gui.add(state, 'widen').name('Widen its street').onChange(applyWidth);
gui.add(state, 'width', 6, 24, 1).name('Street width (m)').onChange(applyWidth);
gui.add(state, 'reroll').name('Another quarter');

const result = gui.addFolder('Result');
result.add(state, 'buildings').disable().listen();
result.add(state, 'refitted').name('refitted blocks').disable().listen();
result.add(state, 'streetWidth').name('street now (m)').disable().listen();

const view = gui.addFolder('View');
view.add(renderer.pathsStyle, 'colorMode', ['ribbon', 'heat', 'class']);
view.add(renderer.cityStyle, 'visible').name('buildings');

applyPlaza();

export { dispose };
