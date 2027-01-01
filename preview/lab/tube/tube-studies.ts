/** Bind Tube controls and browser inspection to one editable viewport run. */

import { grammars, type TubeParams, type TubePresetName } from '#lib';
import { addGrammarControls, refreshPanel } from '../../grammar-panel.ts';
import type { CityTemplate } from '../../viewport-template.ts';
import { capture, triangles } from './tube-capture.ts';
import { lots, type Mode, modes, type Options } from './tube-lots.ts';
import { mountGallery, setCamera, watchFrame } from './tube-stage.ts';

/** Available study names for the editable script. */
export { modes };

type Patch = Partial<TubeParams> & { layerMode?: number; silhouetteMode?: number };
const { tube } = grammars;
const keys = Object.keys(tube.parameters) as (keyof TubeParams)[];
const structural = keys.filter((key) => tube.parameters[key].cadence === 'geometry');
const collections: Mode[] = ['lineup', 'hybrids', 'block', 'silhouette'];

/** Attach the Tube study to the shared template. Dispose before releasing the template. */
export function createTubeLab(template: CityTemplate, options: Options) {
	const study = new Study(template, options);
	const stop = watchFrame(template, study.frame);
	const release = capture(template.renderer);
	const api = {
		setMode: study.setMode,
		setPreset: study.setPreset,
		setParams: study.setParams,
		setMorphTarget: study.setMorphTarget,
		randomize: study.randomize,
		newSeed: study.newSeed,
		setCamera: (pose: Parameters<typeof setCamera>[1]) => setCamera(template, pose),
		getStats: () => study.stats(),
		get ready() {
			return new Promise<void>((resolve) =>
				requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
			);
		},
		dispose() {
			stop();
			study.dispose();
			if (Reflect.get(window, '__tubeLab') !== api) return;
			Reflect.deleteProperty(window, '__tubeLab');
			release();
		}
	};
	Object.assign(window, { __tubeLab: api });
	return api;
}

class Study {
	private readonly params: TubeParams;
	private edits: Partial<TubeParams> = {};
	private layer = 0;
	private silhouette: boolean;
	private builds = 0;
	private gallery?: ReturnType<typeof mountGallery>;
	private readonly refresh: () => void;

	/** Create the first study after all panel callbacks have been bound. */
	constructor(
		private readonly template: CityTemplate,
		private readonly options: Options
	) {
		this.params = { ...tube.presets[options.preset] };
		this.silhouette = options.mode === 'silhouette';
		this.refresh = this.panel(template.gui);
		this.layout();
	}

	/** Reframe on viewport or panel resize. */
	readonly frame = () => this.gallery?.frame();

	/** Replace the layout while retaining the current design. */
	readonly setMode = (mode: Mode) => {
		if (!modes.includes(mode)) throw new RangeError('Unknown Tube mode');
		this.options.mode = mode;
		this.layer = 0;
		this.silhouette = mode === 'silhouette';
		this.layout();
	};

	/** Apply all nine coordinates of a named preset. */
	readonly setPreset = (name: TubePresetName) => {
		this.options.preset = checked(name);
		this.edits = {};
		Object.assign(this.params, tube.presets[name]);
		this.setMode(collections.includes(this.options.mode) ? 'hero' : this.options.mode);
	};

	/** Update the far end of the morph comparison. */
	readonly setMorphTarget = (name: TubePresetName) => {
		this.options.morphTarget = checked(name);
		if (this.options.mode === 'morph') this.layout();
	};

	/** Roll a complete design and a new scene seed. */
	readonly randomize = () => {
		this.template.scene.setValues({ seed: 'random' });
		Object.assign(this.params, tube.sample(this.template.scene.seed));
		this.edits = {};
		if (['lineup', 'silhouette'].includes(this.options.mode)) return this.setMode('hero');
		this.layout();
	};

	/** Keep the design coordinates and vary the solver seed. */
	readonly newSeed = () => {
		this.template.scene.setValues({ seed: 'random' });
		this.layout();
	};

	/** Look and inspection edits preserve the current prototype geometry. */
	readonly setParams = ({ layerMode, silhouetteMode, ...patch }: Patch) => {
		tube.validate(patch);
		if (layerMode !== undefined && ![0, 1, 2, 3].includes(layerMode))
			throw new RangeError('Invalid layerMode');
		if (silhouetteMode !== undefined && ![0, 1].includes(silhouetteMode))
			throw new RangeError('Invalid silhouetteMode');
		this.layer = layerMode ?? this.layer;
		if (silhouetteMode !== undefined) this.silhouette = Boolean(silhouetteMode);
		Object.assign(this.params, patch);
		if (collections.includes(this.options.mode)) Object.assign(this.edits, patch);
		if (structural.some((key) => key in patch)) this.builds++;
		this.gallery?.update(this.sites());
		if (layerMode !== undefined || silhouetteMode !== undefined)
			this.gallery?.inspect(this.layer, this.silhouette);
		this.refresh();
	};

	/** Return renderer measurements and the designs of the visible study. */
	stats() {
		const { renderer, scene } = this.template;
		const buildings = this.sites().map(({ params, ...lot }) => ({ ...lot, ...params }));
		return {
			...renderer.stats,
			...this.options,
			backend: renderer.backend,
			seed: scene.seed,
			builds: this.builds,
			layerMode: this.layer,
			silhouetteMode: Number(this.silhouette),
			buildings,
			triangles: triangles(renderer)
		};
	}

	/** Detach the active gallery on rerun or navigation. */
	dispose(): void {
		this.gallery?.dispose();
		this.gallery = undefined;
	}

	private sites() {
		return lots(this.options, this.params, this.template.scene.seed, this.edits);
	}

	private layout() {
		this.dispose();
		this.gallery = mountGallery(this.template, this.options.mode, this.sites());
		this.builds++;
		this.gallery.inspect(this.layer, this.silhouette);
		this.refresh();
		this.frame();
	}

	private panel(gui: CityTemplate['gui']) {
		const presets = Object.keys(tube.presets) as TubePresetName[];
		const actions = { randomize: this.randomize, newSeed: this.newSeed };
		gui.folders.find((folder) => folder.$title.textContent === 'renderer.stats')?.hide();
		const roll = gui.add(actions, 'randomize').name('Random design');
		roll.domElement.style.setProperty('--widget-color', '#23634e');
		roll.domElement.style.setProperty('--widget-height', '30px');
		gui.add(actions, 'newSeed').name('New seed');
		gui
			.add(this.options, 'mode', [...modes])
			.name('View')
			.onChange(this.setMode);
		const selection = { preset: String(this.options.preset) };
		const choose = (name: string) => this.setPreset(name as TubePresetName);
		gui.add(selection, 'preset', presets).name('Preset').onChange(choose);
		const change = (key: string) => this.setParams({ [key]: this.params[key as keyof TubeParams] });
		addGrammarControls(gui, tube.parameters, this.params, change, { finishKeys: structural });
		const target = gui
			.add(this.options, 'morphTarget', presets)
			.name('Morph target')
			.onChange(this.setMorphTarget);
		return () => {
			const source = tube.presets[this.options.preset];
			selection.preset = keys.every((key) => this.params[key] === source[key])
				? this.options.preset
				: '—';
			target.show(this.options.mode === 'morph');
			refreshPanel(gui);
		};
	}
}

function checked(name: TubePresetName) {
	if (!Object.hasOwn(tube.presets, name)) throw new RangeError(`Unknown Tube preset '${name}'`);
	return name;
}
