/** Raymarch a Brutalist box. Switch to a prism to see why the renderer keeps its mesh. */
import { Envelope, grammars, type VolumeInput } from 'city-core';
import { createCityTemplate } from 'city-template';
import { addGrammarControls } from 'grammar-panel';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	title: 'Analytic relief',
	ground: true,
	renderOnDemand: true,
	camera: { position: [21, 15, 34], target: [0, 10, 0] }
});
const volumes: Record<string, VolumeInput> = {
	box: { width: 18, height: 21, depth: 16 },
	tower: { width: 12, height: 24, depth: 12 },
	prism: { shape: 'prism', sides: 6, radius: 10, height: 21 }
};
const { brutalist } = grammars;
const params = { ...brutalist.presets.monolith };
const building = new Envelope({ name: 'study', volume: volumes.box, ...brutalist.resolve(params) });
scene.add(building);
const style = renderer.envelopeStyle;
style.view = 'analytic';
const state = {
	volume: 'box',
	// The renderer evaluates eligibility on the next frame.
	get fallback() {
		return style.analyticFallback ?? '—';
	}
};
gui
	.add(state, 'volume', Object.keys(volumes))
	.onChange(() => building.setValues({ volume: volumes[state.volume] }));
gui.add(style, 'view', ['analytic', 'mesh']);
gui.add(style, 'analyticField', ['fillet', 'menger', 'twist']);
gui.add(state, 'fallback').name('Mesh reason').listen().disable();
addGrammarControls(
	gui.addFolder('Relief'),
	brutalist.parameters,
	params,
	() => building.setValues({ params }),
	{
		keys: ['bay', 'depth', 'solid', 'gradient', 'finish', 'tone', 'glow', 'glass']
	}
);

export { dispose };
