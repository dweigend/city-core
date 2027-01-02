/** Inspect the frames, pipes and cladding of a factory, then repeat it along a street. */
import { Envelope, grammars, type VolumeInput } from 'city-core';
import { createCityTemplate } from 'city-template';
import { addGrammarControls, addMeshView, addPresetMenu } from 'grammar-panel';

const { scene, renderer, gui, camera, controls, dispose } = await createCityTemplate({
	title: 'Industrial',
	ground: { color: 0x899398 },
	renderOnDemand: true,
	camera: { position: [21, 15, 32], target: [0, 7, 0] }
});
const { industrial } = grammars;
const params = { ...industrial.presets['ruhr-foundry'] };
const state = { shape: 'hall' };
const shapes: Record<string, VolumeInput[]> = {
	hall: [{ width: 18, depth: 13, height: 14.4 }],
	silo: [{ shape: 'cylinder', radius: 8, height: 18, segments: 12 }],
	row: [14.4, 18, 10.8].map((topY, i) => {
		const x = (i - 1.5) * 14;
		// Adjacent lots suppress openings on the wall that they share.
		return {
			ring: [
				[x, 6],
				[x + 14, 6],
				[x + 14, -6],
				[x, -6]
			],
			bottomY: 0,
			topY,
			edgeRoles: ['street', i === 2 ? 'side' : 'party', 'side', i === 0 ? 'side' : 'party']
		};
	})
};
let halls: Envelope[] = [];
function build(): void {
	scene.remove(...halls);
	halls = shapes[state.shape].map(
		(volume, i) =>
			new Envelope({
				name: `hall-${i}`,
				volume,
				floorHeight: 3.6,
				...industrial.resolve(params)
			})
	);
	scene.add(...halls);
	camera.position.set(21, 15, state.shape === 'row' ? 56 : 32);
	controls.target.set(0, 7, 0);
	controls.update();
}
function update(): void {
	for (const hall of halls) hall.setValues({ params });
}
const panel = gui.addFolder('Factory');
panel.add(state, 'shape', Object.keys(shapes)).onChange(build);
addPresetMenu(panel, industrial.presets, params, update);
// The renderer updates the cladding and palette without changing the frame.
addGrammarControls(gui.addFolder('Design'), industrial.parameters, params, update, {
	finishKeys: ['bayWidth']
});
addMeshView(gui, renderer.envelopeStyle);
build();

export { dispose };
