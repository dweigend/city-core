/** Binds the City Flow viewport controls. The shared panel disposes every binding on teardown. */

import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import {
	type City,
	type CityRenderer,
	type CityScene,
	type CitySnapshot,
	type Grid,
	type Paths,
	Terrain
} from '#lib';
import { frameTimeDecimals } from '../../viewport-template.ts';
import { cityDistricts, type DistrictSettings } from './city-districts.ts';
import { addLocalEdits, addPathSettings } from './city-flow-edits.ts';

/** Active scene nodes. Grid replacement leaves the other authored inputs intact. */
export interface FlowNodes {
	readonly scene: CityScene;
	readonly city: City;
	readonly paths: Paths;
	grid: Grid;
}

/** Readouts and their per-frame refresh, retained for one run of the editable script. */
export interface FlowMetrics {
	readonly values: {
		readonly blocks: string;
		readonly bridges: number;
		readonly closed: number;
		readonly unreachable: number;
		/** CPU time to derive the most recent snapshot, in milliseconds. */
		readonly derive: number;
		readonly drawCalls: number;
		readonly frameMs: number;
	};
	/** Updates structural metrics only when the city snapshot changes. */
	update(): void;
}

const patterns: Grid['pattern'][] = [
	'square',
	'quad',
	'triangle',
	'hex',
	'cartesian',
	'bands',
	'contour',
	'polar',
	'voronoi',
	'polygons'
];
const layouts: DistrictSettings['layout'][] = [
	'river-nested',
	'two-districts',
	'single-district',
	'concave-polar'
];
const fraction = [0, 1, 0.01] as const;

/** Measures the first snapshot read of each structural update. Live styles only affect rendering. */
export function watchFlow(city: City, renderer: CityRenderer): FlowMetrics {
	let previous: CitySnapshot | undefined;
	const values = {
		blocks: '',
		bridges: 0,
		closed: 0,
		unreachable: 0,
		derive: 0,
		get drawCalls() {
			return renderer.stats.drawCalls;
		},
		get frameMs() {
			return renderer.stats.frameMs;
		}
	};
	function update(): void {
		const start = performance.now();
		const snapshot = city.snapshot;
		if (snapshot === previous) return;
		values.derive = performance.now() - start;
		previous = snapshot;
		const built = snapshot.blocks.filter((block) => block.role === 'built').length;
		values.blocks = `${built} / ${snapshot.blocks.length}`;
		values.bridges = snapshot.bridges.length;
		values.closed = snapshot.network.edges.filter((edge) => !edge.open).length;
		values.unreachable = snapshot.unreachable;
	}
	return { values, update };
}

/** Mounts structural editors, live uniforms and read-only metrics in the lab panel. */
export function addFlowControls(
	gui: GUI,
	renderer: CityRenderer,
	nodes: FlowNodes,
	district: DistrictSettings,
	metrics: FlowMetrics
): void {
	const settings = { ...district };
	const rebuild = () => {
		const grid = cityDistricts(settings);
		nodes.scene.remove(nodes.grid).add(grid);
		nodes.grid = grid;
	};
	gui.add(settings, 'layout', layouts).name('Layout').onChange(rebuild);
	gui.add(settings, 'cellSize', 10, 90, 1).name('Block size (m)').onFinishChange(rebuild);
	gui
		.add(renderer.pathsStyle, 'colorMode', ['ribbon', 'heat', 'class', 'profile'])
		.name('Color mode');
	gui.add(renderer.cityStyle, 'blockHeight', 0, 30, 0.5).name('Block height (m)');
	addDistricts(gui.addFolder('Districts').close(), nodes, settings, rebuild);
	addPathSettings(gui.addFolder('Paths').close(), nodes.paths);
	addStyle(gui.addFolder('Display'), renderer);
	addLocalEdits(gui.addFolder('Local edits'), nodes.city, nodes.paths);
	const panel = gui.addFolder('Metrics');
	const { values } = metrics;
	panel.add(values, 'blocks').name('Built / total').disable().listen();
	panel.add(values, 'bridges').name('Bridges').disable().listen();
	panel.add(values, 'closed').name('Closed lanes').disable().listen();
	panel.add(values, 'unreachable').name('Unreachable').disable().listen();
	panel.add(values, 'derive').name('Derive (ms)').decimals(frameTimeDecimals).disable().listen();
	panel.add(values, 'drawCalls').name('Draw calls').disable().listen();
	panel.add(values, 'frameMs').name('Frame (ms)').decimals(frameTimeDecimals).disable().listen();
}

function addDistricts(
	folder: GUI,
	nodes: FlowNodes,
	settings: DistrictSettings,
	rebuild: () => void
): void {
	const { scene } = nodes;
	folder
		.add({ seed: scene.seed }, 'seed', 0, 1000, 1)
		.name('Seed')
		.onFinishChange((seed) => scene.setValues({ seed }));
	for (const key of ['patternA', 'patternB', 'patternC'] as const)
		folder
			.add(settings, key, patterns)
			.name(`Pattern ${key.slice(-1)}`)
			.onChange(rebuild);
	folder
		.add(settings, 'shore', ['clip', 'morph', 'none'])
		.name('Shore')
		.onChange(() => {
			nodes.grid.setValues({ adapt: { terrain: 'height', shore: settings.shore } });
		});
	addTerrain(folder, scene);
}

function addTerrain(folder: GUI, scene: CityScene): void {
	const initial = scene.children.find((child) => child instanceof Terrain);
	const terrain = initial ?? new Terrain({ size: 256, spacing: 4, relief: 28, sea: 3.5 });
	const state = {
		terrain: Boolean(initial),
		relief: terrain.relief,
		sea: terrain.sea ?? 0
	};
	folder
		.add(state, 'terrain')
		.name('Terrain')
		.onChange((enabled) => {
			if (enabled) scene.add(terrain);
			else scene.remove(terrain);
		});
	folder
		.add(state, 'relief', 0, 90, 1)
		.name('Relief (m)')
		.onFinishChange((relief) => terrain.setValues({ relief }));
	folder
		.add(state, 'sea', -5, 20, 0.5)
		.name('Sea (m)')
		.onFinishChange((sea) => terrain.setValues({ sea }));
	folder.add({ migrate: () => scene.tick(20) }, 'migrate').name('Migrate river (+20)');
}

function addStyle(folder: GUI, renderer: CityRenderer): void {
	folder.add(renderer.pathsStyle, 'visible').name('Paths');
	folder.add(renderer.pathsStyle, 'opacity', ...fraction).name('Opacity');
	folder.add(renderer.pathsStyle, 'halo', ...fraction).name('Halo');
	folder.add(renderer.cityStyle, 'visible').name('Blocks');
	folder.add(renderer.cityStyle, 'courtyards').name('Courtyards');
	folder.add(renderer.gridStyle, 'visible').name('Grid');
	folder.add(renderer.terrainStyle, 'contours', ...fraction).name('Contours');
	folder
		.add({ radius: renderer.horizon ?? 0 }, 'radius', 0, 2500, 100)
		.name('Horizon (m)')
		.onFinishChange((radius) => {
			renderer.horizon = radius;
		});
}
