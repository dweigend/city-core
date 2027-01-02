/** Switch setbacks off to see which beds depend on the terraces of a stepped house. */
import { Envelope, Flora, steppedVolume } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, camera, controls, gui, dispose } = await createCityTemplate({
	title: 'Terrace gardens',
	ground: { color: 0xc7c8b3 },
	camera: { position: [33, 42, 49], target: [0, 16, 0] }
});
const footprint = [
	[-10, 8],
	[10, 8],
	[10, -8],
	[-10, -8]
] as const;
const state = { floors: 10, setbacks: true };
const house = new Envelope({
	name: 'house',
	volume: steppedVolume({ footprint, ...state }),
	roofs: true,
	surfaces: { wall: { color: 0xecdcbf }, roof: { color: 0x788876 } }
});
const garden = new Flora({ name: 'gardens', trees: 0.6, decks: 1 });
scene.add(house, garden);

// The sibling Flora node derives new habitats from each exposed roof.
function reshape(): void {
	house.setValues({ volume: steppedVolume({ footprint, ...state }) });
	const height = house.volume.topY;
	camera.position.sub(controls.target).setLength(height + 32);
	controls.target.y = height / 2;
	camera.position.add(controls.target);
	controls.update();
	beds.updateDisplay();
}
gui.add(state, 'floors', 4, 15, 1).onChange(reshape);
gui.add(state, 'setbacks').onChange(reshape);
const beds = gui
	.add(
		{
			get decks() {
				return garden.plan.surfaces.decks.length;
			}
		},
		'decks'
	)
	.disable();

export { dispose };
