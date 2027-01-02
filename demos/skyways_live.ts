/**
 * Live Skyways · A small travel simulation asks for links, uses them and widens the busy ones.
 *
 * - The host sees topology only: houses, ports and walking distances, never coordinates.
 * - Decks are colored by load. New loads write a uniform array and rebuild nothing (A8).
 * - Raise `demand` and watch decks fill up. `reset` starts again with an empty network.
 */
import { City, Grid, Paths, Skyways, Terrain } from 'city-core';
import { createCityTemplate } from 'city-template';
import { SkywayHost, type SkywayHostTick } from 'skyways-host';

const template = await createCityTemplate({
	seed: 42,
	title: 'Live Skyways',
	camera: { position: [66, 136, 152], target: [0, 8, 4], far: 1200 },
	stage: { fog: false }
});
const { scene, renderer, gui } = template;

const terrain = new Terrain({
	name: 'valley',
	size: 220,
	spacing: 4,
	relief: 22,
	runoff: 0.65,
	riverPattern: 'bend',
	sinuosity: 0.72
});
const grid = new Grid({
	name: 'city',
	pattern: 'polygons',
	cellSize: 34,
	region: [
		[-88, -74],
		[88, -74],
		[88, 74],
		[-88, 74]
	],
	adapt: { terrain: 'height', shore: 'clip' }
});
const city = new City({ massing: { minFloors: 4, maxFloors: 12 } });
const live = new Skyways({ name: 'live', pattern: 'requests' });
const skyways = new Skyways({ maxGrade: 0.06, width: 2.4 }).add(live);
scene.add(terrain, grid, new Paths({ laneWidth: 4.5, maxWidth: 11 }), city, skyways);

/** Steps before the first frame, so the scene opens with a grown network. */
const warmUpSteps = 200;
/** Pause between two automatic steps in milliseconds. */
const pace = 650;
let host = new SkywayHost(skyways.topology, scene.seed);

const state = { playing: true, demand: 1, step, reset, tick: 0, links: 0, onSkyways: '', walk: 0 };

/** One loop: the planner reports, the host routes trips, the layer takes over links and loads. */
function advance(): SkywayHostTick {
	const result = host.step(live.reports);
	const { requests, loads, requestsChanged } = result;
	live.setValues(requestsChanged ? { requests, loads } : { loads });
	state.links = live.reports.filter((report) => report.feasible).length;
	return result;
}

function show({ tick, trips, skywayTrips, meanDistance }: SkywayHostTick): void {
	state.tick = tick;
	state.onSkyways = `${skywayTrips} of ${trips}`;
	state.walk = Math.round(meanDistance);
}

function step(): void {
	show(advance());
}

/** Drops all links. The same seed repeats the same trips. */
function reset(): void {
	host.reset();
	live.setValues({ requests: [], loads: [] });
	step();
}

/** Grows a network within one call. Only the last step is shown. */
function warmUp(): void {
	for (let i = 1; i < warmUpSteps; i++) advance();
	step();
}

/** Another city needs another host, because unit and port keys are new. */
function rebuild(seed: number): void {
	live.setValues({ requests: [], loads: [] });
	scene.setValues({ seed });
	host = new SkywayHost(skyways.topology, seed);
	host.demand = state.demand;
	warmUp();
}

const loop = gui.addFolder('Host');
loop.add(state, 'playing');
loop.add(state, 'demand', 0.25, 3, 0.25).onChange((demand: number) => {
	host.demand = demand;
});
loop.add(state, 'step').name('single step');
loop.add(state, 'reset');
loop.add({ seed: scene.seed }, 'seed', 0, 999, 1).onFinishChange(rebuild);

const travel = gui.addFolder('Travel');
travel.add(state, 'tick').disable().listen();
travel.add(state, 'links').name('built links').disable().listen();
travel.add(state, 'onSkyways').name('trips on skyways').disable().listen();
travel.add(state, 'walk').name('mean route (m)').disable().listen();

const style = renderer.skywaysStyle;
style.colorMode = 'load';
style.cores = false;
renderer.gridStyle.visible = false;
renderer.terrainStyle.contours = 0.12;
const view = gui.addFolder('View');
view.add(style, 'colorMode', ['load', 'material', 'grade']);
view.add(style, 'ports');
view.add(renderer.cityStyle, 'visible').name('city');

warmUp();
const timer = setInterval(() => {
	if (state.playing) step();
}, pace);

function dispose(): Promise<void> {
	clearInterval(timer);
	return template.dispose();
}

export { dispose };
