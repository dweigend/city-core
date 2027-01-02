/** Explore twenty Eco systems. Try ?preset=algae-pbr&volume=drum&finish=solarpunk&seed=3 */
import { type EcoPresetName, Envelope, grammars, steppedVolume, type VolumeInput } from 'city-core';
import { createCityTemplate } from 'city-template';
import { addGrammarControls, addMeshView, addPresetMenu } from 'grammar-panel';

const { eco } = grammars;
const volumes: Record<string, VolumeInput> = {
	box: { width: 20, depth: 16, height: 22.4 },
	tiers: steppedVolume({
		footprint: [
			[-11, 9],
			[11, 9],
			[11, -9],
			[-11, -9]
		],
		floors: 7
	}),
	drum: { shape: 'cylinder', radius: 10, height: 22.4, segments: 16 }
};
const query = new URLSearchParams(location.search);
const presets = Object.keys(eco.presets) as EcoPresetName[];
const preset = presets.find((name) => name === query.get('preset')) ?? presets[0];
const params = { ...eco.presets[preset] };
const finish = query.get('finish');
if (finish && eco.parameters.finish.options.includes(finish)) Object.assign(params, { finish });
const seed = Number(query.get('seed') ?? 7);
const state = {
	volume: Object.keys(volumes).find((name) => name === query.get('volume')) ?? 'box'
};
const { scene, renderer, gui, dispose } = await createCityTemplate({
	title: 'Eco architecture',
	renderOnDemand: true,
	ground: { color: 0xa6afa4 },
	seed: Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff ? seed : 7,
	camera: { position: [26, 18, 41], target: [0, 11, 0] }
});
const building = new Envelope({
	name: 'garden',
	volume: volumes[state.volume],
	...eco.resolve(params)
});
scene.add(building);

// A new volume changes the shell. Finish, tone and glow update only the shader table.
function update(): void {
	building.setValues({ params });
}
const panel = gui.addFolder('Building');
panel
	.add(state, 'volume', Object.keys(volumes))
	.onChange(() => building.setValues({ volume: volumes[state.volume] }));
addPresetMenu(panel, eco.presets, params, update);
addGrammarControls(gui.addFolder('Design'), eco.parameters, params, update);
addMeshView(gui, renderer.envelopeStyle);

export { dispose };
