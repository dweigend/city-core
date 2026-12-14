/** Mounts district pattern and terrain controls for the Space lab. */

import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { type CityNode, type CityScene, Grid, Terrain } from '#lib';

type Edit = (apply: () => void) => boolean;

const seaRange = [-10, 40, 0.5] as const;
const valley = { size: 256, relief: 30, sea: 3 };
const gridPatterns: readonly Grid['pattern'][] = [
	'square',
	'quad',
	'triangle',
	'hex',
	'voronoi',
	'polygons',
	'cartesian',
	'bands',
	'contour',
	'polar'
];

/** Toggles terrain and shoreline adaptation on the lab grid. */
export function addGround(folder: GUI, scene: CityScene, edit: Edit): void {
	const grid = scene.children.find((node) => node instanceof Grid);
	const base = grid ?? new Grid();
	const districts = base.children.filter((node) => node instanceof Grid);
	if (grid && !districts.length) districts.push(grid);
	for (const district of districts) addDistrict(folder, district, edit);
	const terrain = scene.children.find((node) => node instanceof Terrain) ?? new Terrain(valley);
	addTerrainToggle(folder, scene, terrain, base, !grid, edit);
	addSea(folder, terrain, edit);
}

function addTerrainToggle(
	folder: GUI,
	scene: CityScene,
	terrain: Terrain,
	base: Grid,
	syntheticGrid: boolean,
	edit: Edit
): void {
	const index = scene.children.indexOf(terrain);
	const preceding = index < 0 ? undefined : scene.children.slice(0, index);
	const extraGrid = syntheticGrid ? base : undefined;
	const removable = extraGrid ? [terrain, extraGrid] : [terrain];
	const ground = { clip: index >= 0 };
	const toggle = folder.add(ground, 'clip').name('Terrain + clip');
	toggle.onChange((active) => {
		const children = scene.children;
		const adapt = base.adapt;
		const apply = () => {
			if (active) attachTerrain(scene, terrain, extraGrid, preceding);
			else scene.remove(...removable);
			base.setValues({
				adapt: { ...adapt, terrain: active ? 'height' : 'none', shore: active ? 'clip' : 'none' }
			});
		};
		if (edit(apply)) return;
		scene.remove(...scene.children.filter((node) => !children.includes(node)));
		scene.add(...children);
		base.setValues({ adapt: adapt ?? {} });
		ground.clip = terrain.parent === scene;
		toggle.updateDisplay();
	});
}

/** Reinsert after the last surviving predecessor to preserve anonymous child seeds. */
function attachTerrain(
	scene: CityScene,
	terrain: Terrain,
	base: Grid | undefined,
	preceding: readonly CityNode[] | undefined
): void {
	const { children } = scene;
	const grid = base && base.parent !== scene ? [base] : [];
	if (!preceding) {
		scene.add(...grid, terrain);
		return;
	}
	const index = children.findLastIndex((node) => preceding.includes(node)) + 1;
	scene.add(terrain, ...children.slice(index), ...grid);
}

function addSea(folder: GUI, terrain: Terrain, edit: Edit): void {
	const ground = { sea: terrain.sea ?? valley.sea };
	const sea = folder.add(ground, 'sea', ...seaRange).name('Sea (m)');
	sea.onFinishChange((value) => {
		const previous = terrain.sea;
		if (edit(() => terrain.setValues({ sea: value }))) return;
		terrain.setValues({ sea: previous });
		ground.sea = previous ?? valley.sea;
		sea.updateDisplay();
	});
}

/** Keep pattern-specific options if a new district layout exceeds the Space budget. */
function addDistrict(folder: GUI, district: Grid, edit: Edit): void {
	const model = { pattern: district.pattern };
	const selector = folder.add(model, 'pattern', gridPatterns).name(district.name || 'Grid pattern');
	selector.onChange((pattern) => {
		const { kind, variation, children, ...previous } = district.toJSON();
		if (edit(() => district.setValues({ pattern }))) return;
		district.setValues({ pattern: 'square', ...previous });
		model.pattern = district.pattern;
		selector.updateDisplay();
	});
}
