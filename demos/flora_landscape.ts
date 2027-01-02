/** Grow a patch of free-ground Flora on a watershed. Change the relief under its roots. */
import { Flora, Terrain } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	title: 'Hillside planting',
	seed: 7,
	stage: { ground: false, fog: { near: 55, far: 135 } },
	camera: { position: [27, 24, 41], target: [0, 5, 0] }
});
const hills = new Terrain({
	name: 'hills',
	size: 320,
	spacing: 2,
	relief: 26,
	runoff: 0.35,
	sea: 2
});
const woodland = new Flora({
	name: 'woodland',
	groundWidth: 36,
	groundDepth: 36,
	trees: 0.8,
	ecoHardware: false
});
scene.add(hills, woodland);
renderer.terrainStyle.contours = 0.1;

// The terrain supplies the elevation of each planting site.
const state = { relief: hills.relief, trees: woodland.trees, years: woodland.years };
gui.add(state, 'relief', 10, 36, 1).onFinishChange(() => hills.setValues({ relief: state.relief }));
gui
	.add(state, 'trees', 0, 1, 0.01)
	.onFinishChange(() => woodland.setValues({ trees: state.trees }));
gui.add(state, 'years', 0, 30, 0.5).onChange(() => woodland.setValues({ years: state.years }));
gui.add(renderer.terrainStyle, 'contours', 0, 1, 0.01);

export { dispose };
