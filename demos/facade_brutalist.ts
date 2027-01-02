/** Sample seventeen concrete systems or blend an edited design toward one of sixty presets. */
import { Envelope, grammars, steppedVolume, type VolumeInput } from 'city-core';
import { createCityTemplate } from 'city-template';
import { addGrammarControls, addMeshView, addPresetMenu, refreshPanel } from 'grammar-panel';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	title: 'Brutalist',
	ground: { color: 0xbab5a9 },
	renderOnDemand: true,
	camera: { position: [24, 16, 37], target: [0, 10, 0] }
});
const { brutalist } = grammars;
const params = { ...brutalist.presets.monolith };
const volumes: Record<string, VolumeInput> = {
	block: { width: 20, depth: 15, height: 20 },
	drum: { shape: 'cylinder', radius: 10, height: 22, segments: 12 },
	tiers: steppedVolume({
		footprint: [
			[-11, 8],
			[11, 8],
			[11, -8],
			[-11, -8]
		],
		floors: 7
	})
};
const state = {
	volume: 'block',
	morphTo: 'organ-tower' as keyof typeof brutalist.presets,
	morph: 0
};
const building = new Envelope({
	name: 'institute',
	volume: volumes.block,
	...brutalist.resolve(params)
});
scene.add(building);

// Keep an independent starting point so dragging back always recovers the original.
let origin = { ...params };
function edit(): void {
	origin = { ...params };
	state.morph = 0;
	building.setValues({ params });
	refreshPanel(gui);
}
function blend(): void {
	Object.assign(params, brutalist.lerp(origin, brutalist.presets[state.morphTo], state.morph));
	building.setValues({ params });
	refreshPanel(gui);
}
function sample(): void {
	scene.setValues({ seed: (scene.seed + 1) % 1000 });
	Object.assign(params, brutalist.sample(scene.seed));
	edit();
}

const panel = gui.addFolder('Concrete');
panel
	.add(state, 'volume', Object.keys(volumes))
	.onChange(() => building.setValues({ volume: volumes[state.volume] }));
addPresetMenu(panel, brutalist.presets, params, edit);
panel.add({ sample }, 'sample');
panel
	.add(state, 'morphTo', Object.keys(brutalist.presets) as (keyof typeof brutalist.presets)[])
	.onChange(blend);
panel.add(state, 'morph', 0, 1, 0.01).onChange(blend);
// Finish, tone, glow and glass share the existing mesh.
addGrammarControls(gui.addFolder('Design'), brutalist.parameters, params, edit);
addMeshView(gui, renderer.envelopeStyle);

export { dispose };
