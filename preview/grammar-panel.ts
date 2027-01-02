/** Builds lil-gui controls from grammar descriptors, plus the preset menu and `View` folder of labs. */

import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import type { EnvelopeLodStyle, EnvelopeStyle, FacadeParameterDescriptor } from '#lib';

/** The lil-gui controller methods that labs use after binding, free of its value types. */
export interface GrammarControl {
	show(visible?: boolean): unknown;
	updateDisplay(): unknown;
}

/** Which parameters one folder shows and which of them wait for the end of a drag. */
export interface GrammarControlOptions {
	/** Parameters in display order. Defaults to all of them. */
	readonly keys?: readonly string[];
	/** Parameters that report on `onFinishChange`, because they rebuild too much to follow a drag. */
	readonly finishKeys?: readonly string[];
}

/** Slider bounds of the LOD distances in meters; `mid` never drops below its own minimum. */
const NEAR_RANGE = [0, 120] as const;
const MID_RANGE = [90, 400] as const;
/** Largest number of near houses offered by the LOD budget slider. */
const MAX_BUDGET = 1000;
/** Menu entry shown while the design matches no preset. */
const CUSTOM = 'custom';
/** Preset menu of each panel. The root's only `onChange` slot belongs to the viewport's redraw. */
const presetMenus = new WeakMap<GUI, GrammarControl>();

/**
 * Adds one labeled control per grammar parameter to a folder.
 *
 * @param folder - Panel folder that receives the controls.
 * @param parameters - `grammar.parameters`; ranges, steps, menus and labels come from here only.
 * @param values - Mutable object that the controls edit, usually the demo's grammar params.
 * @param onChange - Runs with the changed key after every edit, or on release for `finishKeys`.
 * @returns Controllers by parameter key, for conditional visibility.
 */
export function addGrammarControls(
	folder: GUI,
	parameters: Readonly<Record<string, FacadeParameterDescriptor>>,
	values: object,
	onChange: (key: string) => void,
	{ keys = Object.keys(parameters), finishKeys = [] }: GrammarControlOptions = {}
): Record<string, GrammarControl> {
	const bind = (key: string) => {
		const descriptor = parameters[key];
		if (!descriptor) throw new RangeError(`Unknown grammar parameter '${key}'`);
		const controller = addControl(folder, descriptor, values, key).name(descriptor.label);
		const showPreset = () => presetMenus.get(folder.root)?.updateDisplay();
		if (finishKeys.includes(key)) {
			return controller.onChange(showPreset).onFinishChange(() => onChange(key));
		}
		return controller.onChange(() => {
			showPreset();
			onChange(key);
		});
	};
	return Object.fromEntries(keys.map((key) => [key, bind(key)]));
}

/**
 * Adds a `preset` menu that names the preset equal to `params`, or `custom` after any other edit.
 * It follows every edit of an `addGrammarControls()` control in the same panel, also during the drag
 * of a `finishKeys` control, and script edits through `refreshPanel()`.
 *
 * @param onSelect - Runs after a preset replaced `params` and the panel shows its values.
 */
export function addPresetMenu(
	folder: GUI,
	presets: Readonly<Record<string, object>>,
	params: object,
	onSelect: () => void
): void {
	const names = Object.keys(presets);
	const isCurrent = (name: string) =>
		Object.entries(presets[name]).every(([key, value]) => Reflect.get(params, key) === value);
	const menu = {
		get preset(): string {
			return names.find(isCurrent) ?? CUSTOM;
		},
		set preset(name: string) {
			Object.assign(params, presets[name]);
		}
	};
	const controller = folder.add(menu, 'preset', [CUSTOM, ...names]);
	presetMenus.set(folder.root, controller);
	controller.onChange(() => {
		refreshPanel(folder.root);
		onSelect();
	});
}

/** Shows values that a script changed, e.g. after a randomized design. */
export function refreshPanel(gui: GUI): void {
	for (const controller of gui.controllersRecursive()) controller.updateDisplay();
}

/**
 * Adds the closed `View` folder of a mesh grammar: draw switches and the `EnvelopeSet` LOD tiers.
 *
 * @returns Setter of the near distance that also updates its slider.
 */
export function addMeshView(gui: GUI, style: EnvelopeStyle): (near: number) => void {
	return addLodControls(addView(gui, style).addFolder('LOD'), style.lod);
}

/**
 * Adds the closed `View` folder of a rule grammar: draw switches, the mass and the derivation depth.
 *
 * @returns Setter of the deepest selectable level, usually `envelope.maxDepth` after an edit.
 */
export function addRuleView(gui: GUI, style: EnvelopeStyle): (maxDepth: number) => void {
	const view = addView(gui, style);
	view.add(style, 'mass');
	return addDepthControl(view, style);
}

function addView(gui: GUI, style: EnvelopeStyle): GUI {
	const view = gui.addFolder('View').close();
	for (const key of ['parts', 'wireframe', 'axes'] as const) view.add(style, key);
	return view;
}

function addControl(
	folder: GUI,
	descriptor: FacadeParameterDescriptor,
	values: object,
	key: string
) {
	const target = values as Record<string, unknown>;
	if (descriptor.type === 'choice') return folder.add(target, key, [...descriptor.options]);
	if (descriptor.type === 'boolean') return folder.add(target as Record<string, boolean>, key);
	const { range, step } = descriptor;
	return folder.add(target as Record<string, number>, key, range[0], range[1], step);
}

/** Edits copies of the distances, because the style rejects `near > mid` on every write. */
function addLodControls(folder: GUI, lod: EnvelopeLodStyle): (near: number) => void {
	const distances = { near: lod.near, mid: lod.mid };
	folder.add(lod, 'enabled');
	const near = folder.add(distances, 'near', ...NEAR_RANGE, 1).onChange(setNear);
	folder.add(distances, 'mid', ...MID_RANGE, 1).onChange((mid: number) => {
		setNear(Math.min(lod.near, mid));
		lod.mid = mid;
	});
	folder.add(lod, 'budget', 0, MAX_BUDGET, 1);

	function setNear(value: number): void {
		lod.near = distances.near = Math.min(value, lod.mid);
		near.updateDisplay();
	}
	return setNear;
}

function addDepthControl(view: GUI, style: EnvelopeStyle): (maxDepth: number) => void {
	const state = { depth: String(style.depth) };
	const addMenu = (depths: string[]) =>
		view.add(state, 'depth', depths).onChange((depth: string) => {
			style.depth = depth === 'leaves' ? depth : Number(depth);
		});
	let menu = addMenu([state.depth]);
	return (maxDepth) => {
		const depths = ['leaves', ...Array.from({ length: maxDepth + 1 }, (_, i) => String(i))];
		if (!depths.includes(state.depth)) state.depth = style.depth = 'leaves';
		menu.destroy();
		menu = addMenu(depths);
	};
}
