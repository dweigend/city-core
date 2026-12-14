/** Builds scene-specific Space controls. The viewport panel owns and destroys all bindings. */

import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { type CityScene, Space, type SpaceStyle, spacePatterns } from '#lib';
import { frameTimeDecimals } from '../../viewport-template.ts';
import { addGround } from './space-ground-controls.ts';
import type { SpaceMetrics } from './space-lab-viewer.ts';

type Edit = (apply: () => void, shared?: boolean) => boolean;
type Control = { object: object; updateDisplay(): unknown };
type SpaceKey = keyof typeof sliders | 'pattern' | 'sliceFloors';

const sectionHeight = 24;
const ranges = {
	fraction: [0, 1, 0.01],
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

/** Mounts the lab folders and keeps their inputs bound to the selected scene root. */
export function addSpaceControls(
	gui: GUI,
	scene: CityScene,
	style: SpaceStyle,
	metrics: SpaceMetrics,
	syncCeiling?: (root: Space | undefined) => void
) {
	const rootPanel = gui.addFolder('Active Space').hide();
	addMetrics(gui.addFolder('Metrics'), metrics);
	const rootFolder = gui.addFolder('Space root');
	const edit: Edit = (apply, shared) => {
		try {
			apply();
			if (shared) deriveOtherRoots(scene, metrics.root);
			metrics.derive();
			return true;
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
			return false;
		}
	};
	const picker = watchRoots(rootPanel, scene, rootFolder, edit, (root) => {
		metrics.root = root;
		syncCeiling?.(root);
	});
	addGround(gui.addFolder('Grid & terrain').close(), scene, (apply) => edit(apply, true));
	addStyle(gui.addFolder('Space style'), style, Boolean(syncCeiling));
	return picker;
}

function deriveOtherRoots(scene: CityScene, selected: Space | undefined): void {
	for (const node of scene.children)
		if (node instanceof Space && node !== selected) void node.complex;
}

function watchRoots(
	panel: GUI,
	scene: CityScene,
	folder: GUI,
	edit: Edit,
	onChange: (root: Space | undefined) => void
): () => void {
	const selection = { id: 0 };
	let listed: string[] = [];
	let current: Space | undefined;
	let zones: readonly Space[] = [];
	let refresh: (() => void)[] = [];
	function sync(): void {
		const roots = scene.children.filter((node) => node instanceof Space);
		const root = roots.find((space) => space.id === selection.id) ?? roots[0];
		selection.id = root?.id ?? 0;
		const names = roots.map((space, i) => `${i + 1}. ${space.name || 'Space'}`);
		const entries = roots.map((space, i) => [names[i], space.id] as const);
		const keys = entries.map(([name, id]) => `${id}:${name}`);
		if (keys.length !== listed.length || keys.some((key, i) => key !== listed[i])) {
			listed = keys;
			panel.controllers[0]?.destroy();
			const options = Object.fromEntries(entries);
			if (roots.length > 1) panel.add(selection, 'id', options).name('Root').onChange(sync);
		}
		panel.show(roots.length > 1);
		const nextZones = root?.children.filter((node) => node instanceof Space) ?? [];
		if (root !== current || !sameZones(zones, nextZones)) {
			current = root;
			zones = nextZones;
			refresh = bindRoot(folder, root, zones, edit);
		}
		for (const update of refresh) update();
		onChange(root);
	}
	scene.addEventListener('change', sync);
	sync();
	return () => scene.removeEventListener('change', sync);
}

function sameZones(first: readonly Space[], second: readonly Space[]): boolean {
	return first.length === second.length && first.every((space, i) => space === second[i]);
}

function bindRoot(folder: GUI, root: Space | undefined, zones: readonly Space[], edit: Edit) {
	for (const entry of [...folder.children]) entry.destroy();
	const refresh: (() => void)[] = [];
	if (!root) return refresh;
	addSpace(folder, root, zones, edit, refresh);
	for (const zone of zones) {
		const title = zone.name || zone.district || 'Space';
		addSpace(folder.addFolder(`${title} zone`).close(), zone, [], edit, refresh);
	}
	return refresh;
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
	zones: readonly Space[],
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

/** Update only live uniforms and draw switches. */
function addStyle(folder: GUI, style: SpaceStyle, editCeiling: boolean): void {
	folder.add(style, 'visible').name('Visible');
	folder.add(style, 'lattice').name('Lattice');
	folder.add(style, 'volumes').name('Volumes');
	folder.add(style, 'seamPortals').name('Seam portals');
	if (editCeiling) folder.add(style, 'ceilingContours').name('Contours');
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
