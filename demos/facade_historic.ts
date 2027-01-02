/** Morph between fourteen Historic designs on a house, corner block or party-wall row. */
import { Envelope, grammars, type HistoricPresetName, type VolumeInput } from 'city-core';
import { createCityTemplate } from 'city-template';
import { addGrammarControls, addMeshView, addPresetMenu } from 'grammar-panel';

const { scene, renderer, gui, camera, controls, dispose } = await createCityTemplate({
	title: 'Historic',
	ground: { color: 0xc9beae },
	camera: { position: [16, 13, 30], target: [0, 8, 0] }
});
const { historic } = grammars;
const params = { ...historic.presets['berliner-gruenderzeit'] };
const state = { shape: 'townhouse', morphTo: 'cape-dutch-baroque' as HistoricPresetName, morph: 0 };
const shapes: Record<string, VolumeInput[]> = {
	townhouse: [{ width: 12, height: 17, depth: 11 }],
	palais: [{ width: 24, height: 18, depth: 14 }],
	corner: [
		{
			ring: [
				[-11, 8],
				[2, 8],
				[2, 0],
				[11, 0],
				[11, -9],
				[-11, -9]
			],
			bottomY: 0,
			topY: 17,
			edgeRoles: ['street', 'street', 'street', 'side', 'side', 'side']
		}
	],
	row: [15, 17, 16, 18, 14].map((topY, i) => {
		const x = (i - 2.5) * 9;
		return {
			ring: [
				[x, 5],
				[x + 9, 5],
				[x + 9, -5],
				[x, -5]
			],
			bottomY: 0,
			topY,
			edgeRoles: ['street', i === 4 ? 'side' : 'party', 'side', i === 0 ? 'side' : 'party']
		};
	})
};
let houses: Envelope[] = [];

// Stagger the transition along the street while keeping both endpoints attainable.
function update(): void {
	renderer.envelopeStyle.overrides.warmth = null;
	houses.forEach((house, i) => {
		const blend =
			houses.length === 1 ? state.morph : Math.min(1, Math.max(0, state.morph * 2 - i / 4));
		house.setValues(
			historic.resolve(historic.lerp(params, historic.presets[state.morphTo], blend))
		);
	});
}
function build(): void {
	scene.remove(...houses);
	houses = shapes[state.shape].map(
		(volume, i) => new Envelope({ name: `lot-${i}`, volume, floorHeight: 3.4 })
	);
	scene.add(...houses);
	update();
	const distance: Record<string, number> = { townhouse: 30, palais: 40, corner: 40, row: 60 };
	camera.position.set(16, 14, distance[state.shape]);
	controls.target.set(0, 8, 0);
	controls.update();
}

const panel = gui.addFolder('Street');
panel.add(state, 'shape', Object.keys(shapes)).onChange(build);
addPresetMenu(panel, historic.presets, params, update);
panel
	.add(state, 'morphTo', Object.keys(historic.presets) as (keyof typeof historic.presets)[])
	.onChange(update);
panel.add(state, 'morph', 0, 1, 0.01).onChange(update);
const style = renderer.envelopeStyle;
// Warmth is a uniform override until the next design edit restores the blend.
addGrammarControls(gui.addFolder('Design'), historic.parameters, params, (key) => {
	if (key === 'warmth') style.overrides.warmth = params.warmth;
	else update();
});
addMeshView(gui, style);
build();

export { dispose };
