/** A rectangle of free ground is enough for trees, grass and flowers. */
import { Flora } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	title: 'Meadow',
	seed: 7,
	ground: { color: 0xc2c39e, y: -0.03 },
	camera: { position: [15, 10, 24], target: [0, 1.8, 0] }
});
const planting = { trees: 0.6, blossoms: 0.9, decks: 0.85 };
const meadow = new Flora({
	name: 'meadow',
	groundWidth: 24,
	groundDepth: 18,
	ecoHardware: false,
	...planting
});
scene.add(meadow);

// Wind and season animate the existing plants. Density changes replan on release.
const season = { dayOfYear: meadow.dayOfYear };
gui.add(season, 'dayOfYear', 0, 365, 1).onChange(() => meadow.setValues(season));
gui.add(renderer.floraStyle, 'wind', 0, 1.5, 0.01);
for (const key of ['trees', 'blossoms', 'decks'] as const) {
	gui.add(planting, key, 0, 1, 0.01).onFinishChange(() => meadow.setValues(planting));
}

export { dispose };
