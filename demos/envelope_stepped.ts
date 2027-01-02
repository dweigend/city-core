/** Build a single stepped house from an outline and a floor count, independent of City. */
import { Envelope, steppedVolume } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, gui, camera, controls, dispose } = await createCityTemplate({
	title: 'Stepped volume',
	stage: { fog: { near: 165, far: 300 } },
	ground: true,
	camera: { position: [32, 34, 46], target: [0, 16, 0] }
});
const footprint = [
	[-11, 7],
	[7, 7],
	[11, 3],
	[11, -7],
	[-11, -7]
] as const;
const state = { floors: 10, floorHeight: 3.2, setbacks: true };
const house = new Envelope({
	name: 'corner',
	volume: steppedVolume({ footprint, ...state }),
	roofs: true,
	surfaces: { wall: { color: 0xe9ceb2 }, roof: { color: 0x50757c } }
});
scene.add(house);

// Keep the orbit direction while fitting the second and third tiers at six and ten floors.
function rebuild(): void {
	const { floorHeight, floors } = state;
	house.setValues({ volume: steppedVolume({ footprint, ...state }), floorHeight });
	camera.position.sub(controls.target).setLength(25 + 1.25 * floors * floorHeight);
	controls.target.y = (floors * floorHeight) / 2;
	camera.position.add(controls.target);
	controls.update();
}
gui.add(state, 'floors', 1, 20, 1).onChange(rebuild);
gui.add(state, 'floorHeight', 2.5, 4, 0.1).onChange(rebuild);
gui.add(state, 'setbacks').onChange(rebuild);

export { dispose };
