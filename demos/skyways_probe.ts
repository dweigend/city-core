/**
 * Skyway Probe · Ask first, build later: a probe checks a link without leaving geometry.
 *
 * - `probe` sends the request with `strategy: 'probe'` and shows the report of the planner.
 * - `build` sends the same pair as an `adapter` or `chord`. Only then a deck can appear.
 * - Green ends mark the feasible pair, red ends the rejected one with its reason.
 */
import { City, Grid, type LinkStrategy, Paths, type Port, Skyways, Terrain } from 'city-core';
import { createCityTemplate } from 'city-template';
import { Group, Mesh, MeshBasicNodeMaterial, SphereGeometry, Vector3 } from 'three/webgpu';

const template = await createCityTemplate({
	seed: 42,
	title: 'Skyway Probe',
	camera: { position: [34, 36, 50], target: [0, 10, 0], far: 900 },
	stage: { fog: false }
});
const { scene, renderer, camera, controls, gui } = template;

const grid = new Grid({
	name: 'quarter',
	pattern: 'quad',
	cellSize: 44,
	region: [
		[-44, -40],
		[44, -40],
		[44, 40],
		[-44, 40]
	]
});
const city = new City({ massing: { minFloors: 3, maxFloors: 7, setbacks: false } });
const links = new Skyways({ name: 'links' });
const sheet = new Terrain({ name: 'sheet', size: 120, spacing: 5 });
scene.add(sheet, grid, new Paths({ laneWidth: 6 }), city, links);
renderer.gridStyle.visible = false;
renderer.terrainStyle.contours = 0;

type Pair = readonly [from: Port, to: Port];

/** True when two doors of different houses look at each other, 6 to 26 m apart. */
function areFacing(from: Port, to: Port): boolean {
	const [x, z] = [to.point[0] - from.point[0], to.point[2] - from.point[2]];
	const span = Math.hypot(x, z);
	if (from.unit >= to.unit || span < 6 || span > 26) return false;
	const leaving = (from.normal[0] * x + from.normal[2] * z) / span;
	const arriving = -(to.normal[0] * x + to.normal[2] * z) / span;
	return Math.min(leaving, arriving) > 0.9;
}

function facingPairs(): Pair[] {
	const doors = city.snapshot.ports.filter(({ kind, level }) => kind === 'door' && level >= 2);
	return doors.flatMap((from) => {
		return doors.filter((to) => areFacing(from, to)).map((to) => [from, to] as const);
	});
}

/** Sends one batch of requests and returns their reports in the same order. */
function request(pairs: readonly Pair[], strategy: LinkStrategy) {
	links.setValues({
		requests: pairs.map(([from, to], i) => {
			return { key: `link-${i}`, from: from.key, to: to.key, strategy };
		})
	});
	return links.reports;
}

/**
 * Probes all facing doors at once and keeps one pair per outcome. A probe checks a curved chord.
 * The straight adapter has its own limits, so a pair that allows both comes first.
 */
function findPairs(): Partial<Record<string, Pair>> {
	const pairs = facingPairs();
	const reports = request(pairs, 'probe');
	const passed = pairs.filter((_, i) => reports[i].feasible);
	const both = passed.find((pair) => request([pair], 'adapter')[0].feasible);
	return {
		feasible: both ?? passed[0],
		rejected: pairs.find((_, i) => !reports[i].feasible)
	};
}

const state = {
	pair: 'feasible',
	strategy: 'adapter' as LinkStrategy,
	answer: '',
	length: 0,
	decks: 0,
	probe: () => send('probe'),
	build: () => send(state.strategy),
	reroll
};
const colors: Record<string, number> = { feasible: 0x2f9e5b, rejected: 0xd23c2f };
const ends = new Group();
const ball = new SphereGeometry(0.7, 20, 12);
const paint = new MeshBasicNodeMaterial();
ends.add(new Mesh(ball, paint), new Mesh(ball, paint));
renderer.threeScene.add(ends);
let found = findPairs();

/** Sends the chosen pair alone and shows its report beside the number of built decks. */
function send(strategy: LinkStrategy): void {
	const pair = found[state.pair];
	const [report] = request(pair ? [pair] : [], strategy);
	state.answer = report?.feasible ? 'feasible' : (report?.reason ?? 'no such pair');
	state.length = report?.length ?? 0;
	state.decks = links.plan.layers.reduce((sum, layer) => sum + layer.runs.length, 0);
}

/** Camera offset from the middle of a pair, in meters. */
const offset = new Vector3(20, 30, 26);

/** Moves markers and camera to the chosen pair and probes it. */
function show(): void {
	const pair = found[state.pair];
	ends.visible = pair !== undefined;
	paint.color.set(colors[state.pair]);
	pair?.forEach(({ point }, i) => void ends.children[i].position.set(...point));
	controls.target.copy(ends.children[0].position).lerp(ends.children[1].position, 0.5);
	camera.position.copy(controls.target).add(offset);
	state.probe();
}

function reroll(): void {
	scene.reroll();
	found = findPairs();
	show();
}

gui.add(state, 'pair', ['feasible', 'rejected']).onChange(show);
gui.add(state, 'probe').name('1 · probe');
gui.add(state, 'strategy', ['adapter', 'chord']);
gui.add(state, 'build').name('2 · build');
gui.add(state, 'reroll').name('another quarter');
const report = gui.addFolder('Report');
report.add(state, 'answer').disable().listen();
report.add(state, 'length').name('length (m)').disable().listen();
report.add(state, 'decks').name('decks built').disable().listen();
const view = gui.addFolder('View');
view.add(renderer.skywaysStyle, 'ports');
show();

function dispose(): Promise<void> {
	ends.removeFromParent();
	ball.dispose();
	paint.dispose();
	return template.dispose();
}

export { dispose };
