/**
 * Recipe Facades · Five design slots combine freely on five base volumes.
 *
 * - Pick a `preset`, or mix the slots in `Design`. `auto` lets the seed choose.
 * - `Picked` names the recipes that are in use.
 * - `Randomize` opens every slot and moves on to the next seed.
 * - A new palette only updates GPU uniforms and keeps the geometry (A8).
 */
import { Envelope, grammars, type RecipesParams, type VolumeInput } from 'city-core';
import { createCityTemplate } from 'city-template';
import { addGrammarControls, addPresetMenu, addRuleView, refreshPanel } from 'grammar-panel';

const { recipes } = grammars;
const { scene, renderer, gui, dispose } = await createCityTemplate({
	seed: 42,
	title: 'Recipes',
	camera: { position: [34, 22, 41], target: [0, 6.5, 0] },
	ground: true
});

const state = {
	shape: 'cube',
	// Dimensions, base height and story height in meters.
	width: 15,
	height: 13.6,
	depth: 14,
	segments: 16,
	datum: 0.8,
	floorHeight: 3.2,
	seed: scene.seed,
	picked: ''
};
const slots: RecipesParams = { ...recipes.presets['limestone-classic'] };

/** Maps the current dimensions to the volume of each shape. */
const volumes: Record<string, (size: typeof state) => VolumeInput> = {
	cube: ({ width, height, depth }) => ({ width, height, depth }),
	pentagon: ({ width, height }) => ({ shape: 'prism', sides: 5, radius: width / 2, height }),
	cylinder: ({ width, height, segments }) => {
		return { shape: 'cylinder', radius: width / 2, height, segments };
	},
	pyramid: ({ width, height, depth }) => ({ shape: 'pyramid', width, depth, height }),
	sphere: ({ height, segments }) => ({ shape: 'sphere', radius: height / 2, segments })
};
const envelope = new Envelope({ name: 'building', volume: volumes.cube(state) });
scene.add(envelope);

/** Recolors the saved surfaces without deriving the facade again. */
function syncPalette(): void {
	const { palette, picked } = recipes.pick(slots, { seed: envelope.seed });
	envelope.setValues({ surfaces: palette });
	state.picked = Object.values(picked).join(' · ');
	pickedControl.updateDisplay();
}

/** Derives the facade from the current slots, seed and volume. */
function sync(): void {
	const { shape, seed, datum, floorHeight } = state;
	widthControl.show(shape !== 'sphere');
	depthControl.show(shape === 'cube' || shape === 'pyramid');
	segmentsControl.show(shape === 'cylinder' || shape === 'sphere');
	scene.setValues({ seed });
	const plan = recipes.resolve(slots, { seed: envelope.seed });
	envelope.setValues({ ...plan, volume: volumes[shape](state), datum, floorHeight });
	syncPalette();
	setMaxDepth(envelope.maxDepth);
}

/** Sets every slot to `auto`, so the next seed decides the whole design. */
function randomize(): void {
	state.seed = (state.seed + 1) % 1000;
	Object.assign(slots, recipes.defaults);
	refreshPanel(gui);
	sync();
}

const sceneFolder = gui.addFolder('Scene');
sceneFolder.add(state, 'shape', Object.keys(volumes)).onChange(sync);
addPresetMenu(sceneFolder, recipes.presets, slots, sync);
sceneFolder.add({ randomize }, 'randomize').name('Randomize');
const widthControl = sceneFolder.add(state, 'width', 8, 30, 0.5).onChange(sync);
sceneFolder.add(state, 'height', 6.4, 32, 0.4).onChange(sync);
const depthControl = sceneFolder.add(state, 'depth', 8, 30, 0.5).onChange(sync);
const segmentsControl = sceneFolder.add(state, 'segments', 8, 32, 1).onChange(sync);
sceneFolder.add(state, 'datum', 0, 2.4, 0.1).onChange(sync);
sceneFolder.add(state, 'floorHeight', 2.6, 4.4, 0.2).onChange(sync);
sceneFolder.add(state, 'seed', 0, 999, 1).onChange(sync);

// Labels, menus and choices come from the grammar itself.
const designFolder = gui.addFolder('Design');
addGrammarControls(designFolder, recipes.parameters, slots, (key) => {
	if (key === 'palette') syncPalette();
	else sync();
});
const pickedControl = designFolder.add(state, 'picked').name('Picked').disable();
const setMaxDepth = addRuleView(gui, renderer.envelopeStyle);

sync();

export { dispose };
