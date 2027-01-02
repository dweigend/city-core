/**
 * Hello Space · One node fills the air above a plot with addressable cells.
 *
 * - `new Space()` needs nothing else. A Grid only says where its columns stand.
 * - `pattern` switches from stacked floors to three volumetric lattices.
 * - `cellAt(x, y, z)` turns a point into a key, `neighbors(key)` walks on through the portals.
 */
import { Grid, Space, type SpacePattern, spacePatterns } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	seed: 42,
	title: 'Hello Space',
	camera: { position: [48, 40, 58], target: [0, 11, 0] },
	stage: { fog: false },
	ground: true
});

const grid = new Grid({
	name: 'plot',
	cellSize: 10,
	region: [
		[-20, -15],
		[20, -15],
		[20, 15],
		[-20, 15]
	]
});
const space = new Space({ height: 24, floorHeight: 4 });
scene.add(grid, space);

gui
	.add({ pattern: space.pattern }, 'pattern', spacePatterns)
	.onChange((pattern: SpacePattern) => space.setValues({ pattern }));
gui
	.add({ height: space.height }, 'height', 4, 48, 4)
	.name('height (m)')
	.onFinishChange((height: number) => space.setValues({ height }));
// Stacks take their size from the Grid, so these two only shape the volumetric patterns.
gui
	.add({ cellSize: space.cellSize }, 'cellSize', 7, 16, 1)
	.name('cell size (m)')
	.onFinishChange((cellSize: number) => space.setValues({ cellSize }));
gui
	.add({ seed: scene.seed }, 'seed', 0, 999, 1)
	.onFinishChange((seed: number) => scene.setValues({ seed }));

/** A query in the middle of the plot, 10 m above the ground. */
const query = {
	get cells() {
		return space.complex.cellKeys.length;
	},
	get cellAt() {
		return space.cellAt(3, 10, 3) ?? 'outside';
	},
	get neighbors() {
		const key = space.cellAt(3, 10, 3);
		if (!key) return 0;
		const { up, down, sides } = space.neighbors(key);
		return sides.length + Number(up !== null) + Number(down !== null);
	}
};
const readout = gui.addFolder('Query at (3, 10, 3)');
readout.add(query, 'cells').disable().listen();
readout.add(query, 'cellAt').disable().listen();
readout.add(query, 'neighbors').disable().listen();

const view = gui.addFolder('View');
view.add(renderer.spaceStyle, 'lattice');
view.add(renderer.spaceStyle, 'volumes');
view.add(renderer.spaceStyle, 'opacity', 0, 1, 0.05);

export { dispose };
