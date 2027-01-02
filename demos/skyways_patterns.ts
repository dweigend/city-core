/**
 * Skyway Patterns · Five ways to connect a city above the street, alone or all together.
 *
 * - `show` builds a single pattern or the full stack. Earlier layers reserve ports and air space.
 * - gallery hugs facades, spine lifts a street, spiral winds around a tower, tags pairs houses.
 * - `violations` comes from `skyways.audit()`. A sound plan keeps it at zero.
 */
import { City, Grid, type LinkRequest, Paths, Skyways, Terrain } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	seed: 42,
	title: 'Skyway Patterns',
	camera: { position: [70, 150, 168], target: [0, 8, 4], far: 1200 },
	stage: { fog: false }
});

const terrain = new Terrain({
	name: 'valley',
	size: 240,
	spacing: 4,
	relief: 24,
	runoff: 0.65,
	riverPattern: 'bend',
	sinuosity: 0.72
});
const grid = new Grid({
	name: 'city',
	pattern: 'polygons',
	cellSize: 34,
	region: [
		[-96, -80],
		[96, -80],
		[96, 80],
		[-96, 80]
	],
	adapt: { terrain: 'height', shore: 'clip' }
});
const city = new City({ massing: { minFloors: 3, maxFloors: 14 } });
scene.add(terrain, grid, new Paths({ laneWidth: 4.5, maxWidth: 11 }), city);

const layers: Record<string, () => Skyways> = {
	gallery: () => new Skyways({ name: 'gallery', pattern: 'gallery', galleryLevel: 1 }),
	spine: () => new Skyways({ name: 'spine', pattern: 'spine', spineLevel: 2 }),
	spiral: () => new Skyways({ name: 'spiral', pattern: 'spiral' }),
	tags: () => new Skyways({ name: 'tags', pattern: 'tags', maxLinks: 18 }),
	requests: () => new Skyways({ name: 'requests', requests: roofRequests() })
};

/** A host asks with keys only: link roof ports of houses that are close on the ground. */
function roofRequests(): LinkRequest[] {
	const { units, ground } = skyways.topology;
	const roofs = new Map(
		units.map(({ key, ports }) => [key, ports.filter(({ kind }) => kind === 'roof')])
	);
	return ground.flatMap(({ from, to }) => {
		const targets = roofs.get(to) ?? [];
		return (roofs.get(from) ?? []).flatMap((start) => {
			const goals = targets.filter(({ level }) => level === start.level);
			return goals.map((goal) => {
				return { key: `${start.key}>${goal.key}`, from: start.key, to: goal.key };
			});
		});
	});
}

const skyways = new Skyways({ maxGrade: 0.06, headroom: 2.6, width: 2.4 });
scene.add(skyways);
const state = { show: 'all', reroll, decks: 0, built: 0, rejected: 0, violations: 0 };

/** Replaces the child layers. Their order is their priority. */
function build(): void {
	skyways.remove(...skyways.children);
	const names = state.show === 'all' ? Object.keys(layers) : [state.show];
	skyways.add(...names.map((name) => layers[name]()));
	measure();
}

function measure(): void {
	const { plan } = skyways;
	state.decks = plan.layers.reduce((sum, layer) => sum + layer.runs.length, 0);
	state.built = plan.reports.filter(({ feasible }) => feasible).length;
	state.rejected = plan.reports.length - state.built;
	state.violations = Object.values(skyways.audit()).reduce((sum, hits) => sum + hits, 0);
}

/** Another city has other port keys, so the requests are written again. */
function reroll(): void {
	scene.reroll();
	build();
}

gui.add(state, 'show', ['all', ...Object.keys(layers)]).onChange(build);
gui.add(state, 'reroll');
const metrics = { width: skyways.width, maxGrade: skyways.maxGrade };
const shape = gui.addFolder('Shared limits');
shape.add(metrics, 'width', 1.5, 4, 0.1).name('width (m)').onFinishChange(applyMetrics);
shape.add(metrics, 'maxGrade', 0.03, 0.12, 0.01).name('max grade').onFinishChange(applyMetrics);

/** All layers inherit the limits of their root. */
function applyMetrics(): void {
	skyways.setValues({ ...metrics });
	measure();
}

const plan = gui.addFolder('Plan');
for (const key of ['decks', 'built', 'rejected', 'violations'] as const) {
	plan.add(state, key).disable().listen();
}

const style = renderer.skywaysStyle;
style.colorMode = 'layer';
style.cores = false;
renderer.gridStyle.visible = false;
renderer.terrainStyle.contours = 0.12;
const view = gui.addFolder('View');
view.add(style, 'colorMode', ['layer', 'material', 'grade']);
view.add(style, 'opacity', 0.1, 1, 0.05);
view.add(style, 'cores');
view.add(style, 'ports');
view.add(renderer.cityStyle, 'visible').name('city');

build();

export { dispose };
