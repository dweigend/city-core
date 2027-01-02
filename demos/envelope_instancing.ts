/** Fly down an avenue of 1,000 placements. Open View → LOD to tune the detail budget. */
import { Envelope, EnvelopeSet, grammars } from 'city-core';
import { createCityTemplate } from 'city-template';
import { addMeshView } from 'grammar-panel';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	title: '1,000 buildings',
	ground: { size: 1800 },
	stage: { fog: { near: 140, far: 560 } },
	camera: { position: [-68, 49, 260], target: [18, 8, 105], far: 1200 }
});
const plans = {
	Historic: grammars.historic.resolve(),
	Industrial: grammars.industrial.resolve(),
	Brutalist: grammars.brutalist.resolve(),
	Eco: grammars.eco.resolve(),
	Tube: grammars.tube.resolve(),
	Bare: {}
};
const state = { grammar: 'Historic' as keyof typeof plans };
// A fixed street plan lets us compare all six designs from the same camera.
const placements = Array.from({ length: 1000 }, (_, i) => {
	const column = i % 40;
	const row = Math.floor(i / 40);
	return {
		prototype: (column + row) % 3 === 0 ? 'tower' : 'block',
		position: [(column - 19.5) * 18, 0, (row - 12) * 18],
		tone: ((i * 7) % 13) / 12
	} as const;
});
const district = new EnvelopeSet({ name: 'district', placements });
scene.add(district);

function rebuild(): void {
	// Replace both prototypes so the bare study inherits no facade parameters.
	const design = plans[state.grammar];
	district.remove(...district.prototypes);
	district.add(
		new Envelope({ name: 'tower', volume: { width: 11, depth: 11, height: 23 }, ...design }),
		new Envelope({ name: 'block', volume: { width: 13, depth: 12, height: 13 }, ...design })
	);
}
gui.add(state, 'grammar', Object.keys(plans) as (keyof typeof plans)[]).onChange(rebuild);
Object.assign(renderer.envelopeStyle.lod, { near: 65, mid: 155, budget: 64 });
addMeshView(gui, renderer.envelopeStyle);
rebuild();

export { dispose };
