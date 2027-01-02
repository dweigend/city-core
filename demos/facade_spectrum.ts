/**
 * Spectrum Facades · Eleven continuous coordinates describe every cell facade.
 *
 * - Choose a `shape` and a `preset`, then drag `morph` toward `morphTo`.
 * - `Design` edits single coordinates. Chroma only changes a shader input (A8).
 * - `View` shows parts, wireframe, axes, mass and the depth of the rule grammar.
 */
import {
	Envelope,
	grammars,
	type SpectrumParams,
	type SpectrumPresetName,
	type VolumeInput
} from 'city-core';
import { createCityTemplate } from 'city-template';
import { addGrammarControls, addPresetMenu, addRuleView } from 'grammar-panel';

const { spectrum } = grammars;
const { scene, renderer, gui, dispose } = await createCityTemplate({
	seed: 42,
	title: 'Spectrum',
	camera: { position: [34, 22, 41], target: [0, 6.5, 0] },
	ground: true
});

/** Radius and height in meters shared by all shapes. */
const radius = 7;
const height = 14;
const volumes: Record<string, (rings: number) => VolumeInput> = {
	cube: () => ({ width: 14, depth: 14, height }),
	pentagon: () => ({ shape: 'prism', sides: 5, radius, height }),
	cylinder: () => ({ shape: 'cylinder', radius, height, segments: 24 }),
	pyramid: () => ({ shape: 'pyramid', width: 14, depth: 14, height, topScale: 0.00001 }),
	sphere: (rings) => ({ shape: 'sphere', radius, segments: 24, rings })
};

const presetNames = Object.keys(spectrum.presets) as SpectrumPresetName[];
const state = {
	shape: 'cube',
	morphTo: 'spike-skin' as SpectrumPresetName,
	morph: 0,
	seed: scene.seed
};
const params: SpectrumParams = { ...spectrum.presets['carved-pastel'] };
const style = renderer.envelopeStyle;
const envelope = new Envelope({ name: 'specimen', volume: volumes.cube(0), roofs: true });
let builtVolume = 'cube';
scene.add(envelope);

/** Edited coordinates, blended toward the morph target. */
function blend(): SpectrumParams {
	return spectrum.lerp(params, spectrum.presets[state.morphTo], state.morph);
}

/** Replaces the volume only for a new shape or sphere ring count, so other edits keep its cells. */
function update(): void {
	style.overrides.chroma = null;
	const plan = spectrum.resolve(blend());
	const rings = spectrum.sphereRings(radius, plan.params.bayWidth);
	const nextVolume = state.shape === 'sphere' ? `sphere/${rings}` : state.shape;
	const resized = nextVolume !== builtVolume;
	envelope.setValues(resized ? { ...plan, volume: volumes[state.shape](rings) } : plan);
	builtVolume = nextVolume;
}

const sceneFolder = gui.addFolder('Scene');
sceneFolder.add(state, 'shape', Object.keys(volumes)).onChange(update);
addPresetMenu(sceneFolder, spectrum.presets, params, update);
sceneFolder.add(state, 'morphTo', presetNames).onChange(update);
sceneFolder.add(state, 'morph', 0, 1, 0.01).onChange(update);
sceneFolder.add(state, 'seed', 0, 999, 1).onChange((seed: number) => scene.setValues({ seed }));

// Labels, ranges and steps come from the grammar itself.
addGrammarControls(gui.addFolder('Design'), spectrum.parameters, params, (key) => {
	if (key === 'chroma') style.overrides.chroma = blend().chroma;
	else update();
});
update();
addRuleView(gui, style)(envelope.maxDepth);

export { dispose };
