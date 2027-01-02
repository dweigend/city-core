/** Workshops and apartments face a shared courtyard. One bay width sets their rhythm. */
import { Envelope, EnvelopeSet, grammars } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, gui, dispose } = await createCityTemplate({
	title: 'Foundry court',
	stage: { fog: { near: 135, far: 280 } },
	ground: { color: 0xbeb5a5 },
	camera: { position: [44, 51, 69], target: [0, 6, 0] }
});
const workshop = new Envelope({
	name: 'workshop',
	volume: { width: 20, depth: 11, height: 11 },
	floorHeight: 3.6,
	...grammars.industrial.resolve('ruhr-foundry')
});
const apartments = new Envelope({
	name: 'apartments',
	volume: { width: 13, depth: 10, height: 17 },
	floorHeight: 3.4,
	...grammars.historic.resolve('berliner-gruenderzeit')
});
// The gap between the two low front workshops opens a view into the court.
const rhythm = { bayWidth: 3.2 };
const court = new EnvelopeSet({
	name: 'foundry',
	params: rhythm,
	placements: [
		{ prototype: 'workshop', position: [-13, 0, 17], rotationY: Math.PI },
		{ prototype: 'workshop', position: [13, 0, 17], rotationY: Math.PI },
		{ prototype: 'apartments', position: [-15, 0, -17] },
		{ prototype: 'apartments', position: [0, 0, -17] },
		{ prototype: 'apartments', position: [15, 0, -17] },
		{ prototype: 'workshop', position: [-18, 0, 0], rotationY: Math.PI / 2 },
		{ prototype: 'workshop', position: [18, 0, 0], rotationY: -Math.PI / 2 }
	]
}).add(workshop, apartments);
scene.add(court);

// Stay in the overlap of both grammars' supported ranges.
gui.add(rhythm, 'bayWidth', 2.2, 4.5, 0.1).onChange(() => court.setValues({ params: rhythm }));

export { dispose };
