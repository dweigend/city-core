/** Wrap three shells in exposed services and morph between six Tube designs. */
import { Envelope, grammars, type TubePresetName, type VolumeInput } from 'city-core';
import { createCityTemplate } from 'city-template';
import { addGrammarControls, addMeshView, addPresetMenu } from 'grammar-panel';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	title: 'Tube architecture',
	ground: { color: 0xc8d1d6 },
	camera: { position: [25, 17, 39], target: [0, 9, 0] }
});
const { tube } = grammars;
const params = { ...tube.presets.pompidou };
const volumes: Record<string, VolumeInput> = {
	hall: { width: 23, depth: 14, height: 17 },
	tower: { width: 13, depth: 13, height: 24 },
	drum: { shape: 'cylinder', radius: 10, height: 18, segments: 12 }
};
const state = { shape: 'hall', morphTo: 'space-frame' as TubePresetName, morph: 0 };
const building = new Envelope({ name: 'museum', volume: volumes.hall, ...tube.resolve(params) });
scene.add(building);

// Always interpolate from the editable source. The finish controls share the same geometry.
function update(): void {
	const blend = tube.lerp(params, tube.presets[state.morphTo], state.morph);
	building.setValues(tube.resolve(blend));
}
const panel = gui.addFolder('Services');
panel
	.add(state, 'shape', Object.keys(volumes))
	.onChange(() => building.setValues({ volume: volumes[state.shape] }));
addPresetMenu(panel, tube.presets, params, update);
panel
	.add(state, 'morphTo', Object.keys(tube.presets) as (keyof typeof tube.presets)[])
	.onChange(update);
panel.add(state, 'morph', 0, 1, 0.01).onChange(update);
addGrammarControls(gui.addFolder('Design'), tube.parameters, params, update);
addMeshView(gui, renderer.envelopeStyle);

export { dispose };
