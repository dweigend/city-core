/** Mounts district pattern and terrain controls for the Space lab. */

import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { type CityScene, Grid, Terrain } from '#lib';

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
	const terrain = scene.children.find((node) => node instanceof Terrain) ?? new Terrain(valley);
	const base = grid ?? new Grid();
	const districts = base.children.filter((node) => node instanceof Grid);
	if (grid && !districts.length) districts.push(grid);
	for (const district of districts) addDistrict(folder, district, edit);
	const ground = { clip: terrain.parent === scene, sea: terrain.sea ?? valley.sea };
	const toggle = folder.add(ground, 'clip').name('Terrain + clip');
	function setGround(active: boolean): void {
		if (active) scene.add(...(grid ? [terrain] : [base, terrain]));
		else scene.remove(...(grid ? [terrain] : [terrain, base]));
		base.setValues({
			adapt: { ...base.adapt, terrain: active ? 'height' : 'none', shore: active ? 'clip' : 'none' }
		});
	}
	toggle.onChange((active) => {
		if (edit(() => setGround(active))) return;
		ground.clip = !active;
		setGround(ground.clip);
		toggle.updateDisplay();
	});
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
