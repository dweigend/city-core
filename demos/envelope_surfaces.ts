/** Compare the same wall and roof finishes on a bare block and a Historic facade. */
import { Envelope, grammars } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, gui, dispose } = await createCityTemplate({
	title: 'Surface finishes',
	ground: true,
	camera: { position: [15, 16, 38], target: [0, 6, 0] }
});

const volume = { width: 11, height: 13.6, depth: 11 };
const block = new Envelope({ name: 'block', volume, position: [-7, 0, 0], roofs: true });
const house = new Envelope({
	name: 'house',
	volume,
	position: [7, 0, 0],
	floorHeight: 3.4,
	roofs: true,
	...grammars.historic.resolve('berliner-gruenderzeit')
});
scene.add(block, house);

// Replace the surface table alone. The shape and the facade layout stay fixed.
const paint = { wall: 0xc47654, roof: 0x344452, door: 0x214936, roughness: 0.8 };
function repaint(): void {
	const { wall, roof, door, roughness } = paint;
	const surfaces = { wall: { color: wall, roughness }, roof: { color: roof } };
	block.setValues({ surfaces });
	house.setValues({ surfaces: { ...surfaces, door: { color: door } } });
}
for (const key of ['wall', 'roof', 'door'] as const) gui.addColor(paint, key).onChange(repaint);
gui.add(paint, 'roughness', 0, 1, 0.01).onChange(repaint);
repaint();

export { dispose };
