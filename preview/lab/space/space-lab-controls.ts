/** Builds scene-specific Space controls. The viewport panel owns and destroys all bindings. */

import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { type CityScene, Grid, Space, type SpaceStyle, spacePatterns, Terrain } from '#lib';
import { frameTimeDecimals } from '../../viewport-template.ts';
import type { SpaceMetrics } from './space-lab-viewer.ts';

type Edit = (apply: () => void) => boolean;
type Control = { object: object; updateDisplay(): unknown };
type SpaceKey = keyof typeof sliders | 'pattern' | 'sliceFloors';

const sectionHeight = 24;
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
const ranges = {
	fraction: [0, 1, 0.01],
	sea: [-10, 40, 0.5],
	sectionX: [-90, 90, 1],
	sectionY: [-32, 96, 1]
} as const;
const sliders = {
	floorHeight: ['Floor height (m)', 2, 8, 0.5],
	height: ['Height (m)', 4, 96, 4],
	depth: ['Depth (m)', 0, 32, 4],
	cellSize: ['Cell size (m)', 6, 24, 1],
	organic: ['Organic', ...ranges.fraction],
	weightSpread: ['Weight spread', ...ranges.fraction],
	relaxSteps: ['Relax steps', 0, 8, 1]
} as const;

/** Attaches folders to the supplied viewport GUI. No listeners outlive that panel. */
export function addSpaceControls(
	gui: GUI,
	scene: CityScene,
	root: Space,
	style: SpaceStyle,
	metrics: SpaceMetrics
): void {
	addMetrics(gui.addFolder('Metrics'), metrics);
	const zones = root.children.filter((node) => node instanceof Space);
	const refresh: (() => void)[] = [];
	const edit: Edit = (apply) => {
		try {
			apply();
			metrics.derive();
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
			return false;
		}
		for (const sync of refresh) sync();
		return true;
	};
	addSpace(gui.addFolder('Space root'), root, zones, edit, refresh);
	for (const zone of zones) {
		const title = zone.name || zone.district || 'Space';
		addSpace(gui.addFolder(`${title} zone`).close(), zone, [], edit, refresh);
	}
	addGround(gui.addFolder('Grid & terrain').close(), scene, edit);
	addStyle(gui.addFolder('Space style'), style);
}

/** Shows the measured snapshot and last render without triggering a derivation. */
function addMetrics(folder: GUI, data: SpaceMetrics): void {
	folder.add(data, 'cells').name('Cells').disable().listen();
	folder.add(data, 'seamTwins').name('Seam twins').disable().listen();
	folder.add(data, 'deriveMs').name('Derive (ms)').decimals(frameTimeDecimals).disable().listen();
	folder.add(data, 'drawCalls').name('Draw calls').disable().listen();
	folder.add(data, 'frameMs').name('Frame (ms)').decimals(frameTimeDecimals).disable().listen();
}

/** The root sets the datum and changes slicing for all districts together. */
function addSpace(
	folder: GUI,
	space: Space,
	zones: Space[],
	edit: Edit,
	refresh: (() => void)[]
): void {
	const root = !(space.parent instanceof Space);
	const keys: (keyof typeof sliders)[] = ['height', 'depth'];
	if (root) keys.unshift('floorHeight');
	if (!zones.length) keys.push('cellSize', 'organic', 'weightSpread', 'relaxSteps');
	for (const key of keys) {
		const [label, min, max, step] = sliders[key];
		const model = { [key]: space[key] };
		const slider = folder.add(model, key, min, max, step).name(label);
		slider.onFinishChange(spaceEdit(edit, key, space));
		refresh.push(() => {
			model[key] = space[key];
			slider.updateDisplay();
		});
	}
	if (root)
		folder
			.add({ sliceFloors: space.sliceFloors }, 'sliceFloors')
			.name('Slice floors')
			.onChange(spaceEdit(edit, 'sliceFloors', space, ...zones));
	if (!zones.length)
		folder
			.add({ pattern: space.pattern }, 'pattern', spacePatterns)
			.name('Pattern')
			.onChange(spaceEdit(edit, 'pattern', space));
}

/** Restore authored values, including an absent override for inherited dimensions. */
function spaceEdit(edit: Edit, key: SpaceKey, ...nodes: Space[]) {
	return function (this: Control, value: number | boolean | string): void {
		const previous = nodes.map((node) => node.toJSON()[key]);
		const apply = () => {
			for (const node of nodes) node.setValues({ [key]: value });
		};
		if (edit(apply)) return;
		nodes.forEach((node, i) => void node.setValues({ [key]: previous[i] }));
		Object.assign(this.object, { [key]: nodes[0][key] });
		this.updateDisplay();
	};
}

/** Preserve the sibling order used for seeds when toggling an authored Terrain back on. */
function addGround(folder: GUI, scene: CityScene, edit: Edit): void {
	const original = scene.children;
	const grid = original.find((node) => node instanceof Grid);
	const terrain = original.find((node) => node instanceof Terrain) ?? new Terrain(valley);
	const base = grid ?? new Grid();
	const districts = base.children.filter((node) => node instanceof Grid);
	if (grid && !districts.length) districts.push(grid);
	for (const district of districts) addDistrict(folder, district, edit);
	const ground = { clip: terrain.parent === scene, sea: terrain.sea ?? valley.sea };
	const toggle = folder.add(ground, 'clip').name('Terrain + clip');
	function setGround(active: boolean): void {
		if (active) scene.add(...original, base, terrain);
		else scene.remove(...(grid ? [terrain] : [terrain, base]));
		base.setValues({ adapt: active ? { terrain: 'height', shore: 'clip' } : {} });
	}
	toggle.onChange((active) => {
		if (edit(() => setGround(active))) return;
		ground.clip = !active;
		setGround(ground.clip);
		toggle.updateDisplay();
	});
	const sea = folder.add(ground, 'sea', ...ranges.sea).name('Sea (m)');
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

/** Update only live uniforms and draw switches. */
function addStyle(folder: GUI, style: SpaceStyle): void {
	folder.add(style, 'visible').name('Visible');
	folder.add(style, 'lattice').name('Lattice');
	folder.add(style, 'volumes').name('Volumes');
	folder.add(style, 'seamPortals').name('Seam portals');
	folder.add(style, 'opacity', ...ranges.fraction).name('Opacity');
	addSection(folder, style, 'X', 0);
	addSection(folder, style, 'Y', sectionHeight);
}

/** A disabled plane retains its slider position until the cut is enabled again. */
function addSection(folder: GUI, style: SpaceStyle, axis: 'X' | 'Y', position: number): void {
	const key = `section${axis}` as const;
	const plane = { active: false, position };
	const apply = () => {
		style[key] = plane.active ? plane.position : null;
	};
	folder.add(plane, 'active').name(`Cut ${axis}`).onChange(apply);
	const slider = folder.add(plane, 'position', ...ranges[key]);
	slider.name(`Section ${axis} (m)`).onChange(apply);
}
