/** Retain a Historic street wall and build a Tube or Eco addition on its roof line. */
import { Envelope, grammars } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, gui, dispose } = await createCityTemplate({
	title: 'Rooftop addition',
	ground: true,
	camera: { position: [25, 19, 43], target: [0, 12, 0] }
});
const footprint = { width: 18, depth: 14 };
const base = new Envelope({
	name: 'original',
	volume: { ...footprint, height: 13.6 },
	floorHeight: 3.4,
	...grammars.historic.resolve('berliner-gruenderzeit'),
	capRole: 'joint'
});
// Both grammars trim their relief at the joint. The addition starts at the old cornice.
const designs = {
	Tube: grammars.tube.resolve('pompidou'),
	Eco: grammars.eco.resolve('bamboo-arch')
};
const state = { addition: 'Tube' as keyof typeof designs, floors: 3 };
const addition = new Envelope({
	name: 'addition',
	volume: { ...footprint, height: state.floors * 3.2 },
	position: [0, base.volume.topY, 0],
	baseRole: 'joint',
	...designs[state.addition]
});
scene.add(base, addition);
gui
	.add(state, 'addition', Object.keys(designs) as (keyof typeof designs)[])
	.onChange(() => addition.setValues(designs[state.addition]));
gui.add(state, 'floors', 2, 5, 1).onChange(() => {
	addition.setValues({ volume: { ...footprint, height: state.floors * 3.2 } });
});

export { dispose };
