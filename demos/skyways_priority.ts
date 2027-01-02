/**
 * Skyway Priority · Two layers want the same walls. The order of the siblings decides who gets them.
 *
 * - `first` rebuilds the same two layers in the other order. Nothing else changes.
 * - Each layer reserves its ports and its air space. Later ones route around them or give up.
 * - Compare the lengths below: teal decks belong to the first layer, orange to the second.
 */
import { City, Grid, Paths, type SkywayLayerPlan, Skyways, Terrain } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	seed: 42,
	title: 'Skyway Priority',
	camera: { position: [60, 72, 84], target: [0, 12, 2], far: 900 },
	stage: { fog: false }
});

const grid = new Grid({
	name: 'quarter',
	pattern: 'polygons',
	cellSize: 36,
	region: [
		[-50, -44],
		[50, -44],
		[50, 44],
		[-50, 44]
	]
});
const city = new City({ massing: { minFloors: 6, maxFloors: 8, setbacks: false } });
const skyways = new Skyways({ width: 2.4 });
const sheet = new Terrain({ name: 'sheet', size: 140, spacing: 5 });
scene.add(sheet, grid, new Paths({ laneWidth: 8, maxWidth: 10 }), city, skyways);
renderer.gridStyle.visible = false;
renderer.terrainStyle.contours = 0;

type LayerName = 'gallery' | 'tags';
const state = { first: 'gallery' as LayerName, galleryLevel: 5, reroll };

/** Ribbons along the facades. At level 5 they pass the doors that `tags` wants to use. */
function gallery(): Skyways {
	const { galleryLevel } = state;
	return new Skyways({ name: 'gallery', pattern: 'gallery', galleryLevel, maxLinks: 120 });
}

/** Direct links between any two houses that face each other, on every floor from 4 up. */
function tags(): Skyways {
	const tagRule = { from: '*', to: '*', skyDeck: false };
	return new Skyways({ name: 'tags', pattern: 'tags', tagRule, minVerticalGap: 1, maxLinks: 120 });
}

interface LayerResult {
	links: number;
	length: number;
}
const results: Record<LayerName, LayerResult> = {
	gallery: { links: 0, length: 0 },
	tags: { links: 0, length: 0 }
};
const audit = { violations: 0 };

function read({ runs }: SkywayLayerPlan): LayerResult {
	const length = runs.reduce((sum, run) => sum + run.length, 0);
	return { links: runs.length, length: Math.round(length) };
}

/** Adds both layers in the chosen order and reads what each of them could build. */
function build(): void {
	skyways.remove(...skyways.children);
	const order = state.first === 'gallery' ? [gallery(), tags()] : [tags(), gallery()];
	skyways.add(...order);
	for (const layer of skyways.plan.layers) {
		Object.assign(results[layer.key as LayerName], read(layer));
	}
	audit.violations = Object.values(skyways.audit()).reduce((sum, hits) => sum + hits, 0);
}

function reroll(): void {
	scene.reroll();
	build();
}

gui.add(state, 'first', ['gallery', 'tags']).name('first layer').onChange(build);
gui.add(state, 'galleryLevel', 1, 6, 1).name('gallery level').onFinishChange(build);
gui.add(state, 'reroll');

const comparison = gui.addFolder('Built with this order');
for (const name of ['gallery', 'tags'] as const) {
	comparison.add(results[name], 'links').name(`${name} decks`).disable().listen();
	comparison.add(results[name], 'length').name(`${name} (m)`).disable().listen();
}
comparison.add(audit, 'violations').name('audit violations').disable().listen();

const style = renderer.skywaysStyle;
style.colorMode = 'layer';
style.cores = false;
const view = gui.addFolder('View');
view.add(style, 'colorMode', ['layer', 'material']);
view.add(style, 'ports');
view.add(renderer.cityStyle, 'visible').name('city');

build();

export { dispose };
