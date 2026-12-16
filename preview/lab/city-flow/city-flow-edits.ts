/** Mounts metric path settings and two reversible examples of protected edits in the lab GUI. */

import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import type { City, Paths, PathsInputs, Street } from '#lib';

const sliders = {
	laneWidth: ['Lane width (m)', 1, 8, 0.1],
	maxWidth: ['Max width (m)', 2, 20, 0.1],
	quayWidth: ['Quay width (m)', 1, 16, 0.1],
	plazaRadius: ['Corner cut (m)', 0, 24, 0.5],
	bridgeWidth: ['Deck width (m)', 1, 6, 0.1],
	bridgeSpan: ['Max span (m)', 0, 120, 1],
	minWidth: ['Min block (m)', 1, 12, 0.1],
	maxGrade: ['Max grade', 0, 0.3, 0.01],
	detourThreshold: ['Detour ratio', 1, 6, 0.1],
	superblock: ['Merge budget', 0, 12, 0.5],
	asymmetry: ['Asymmetry', 0, 1, 0.05]
} as const;

/** Commits metric changes on release, restoring the slider if the width pair is invalid. */
export function addPathSettings(folder: GUI, paths: Paths): void {
	for (const key of Object.keys(sliders) as (keyof PathsInputs)[]) {
		const [label, min, max, step] = sliders[key];
		const state = { value: paths[key] };
		const control = folder.add(state, 'value', min, max, step).name(label);
		control.onFinishChange((value) => {
			try {
				paths.setValues({ [key]: value });
			} catch (error) {
				if (!(error instanceof RangeError)) throw error;
				state.value = paths[key];
				control.updateDisplay();
			}
		});
	}
}

/** Retains authored settings while the selected addresses become dormant or are restored. */
export function addLocalEdits(folder: GUI, city: City, paths: Paths): void {
	const state = { plaza: false, corridor: false };
	const blocks = city.blocks;
	const scope = paths.scope;
	folder
		.add(state, 'plaza')
		.name('Demolish to plaza')
		.onChange((enabled) => {
			const built = city.snapshot.blocks.filter((block) => block.role === 'built');
			const site =
				built.find(({ cell }) =>
					city.snapshot.plan.fronts[cell].some((edge) => edge.rank === 'quay')
				) ?? built[0];
			city.setValues({ blocks: enabled && site ? { ...blocks, [site.key]: 'plaza' } : blocks });
		});
	folder
		.add(state, 'corridor')
		.name('Widen corridor')
		.onChange((enabled) => {
			const edges = corridor(city.snapshot.network.edges);
			paths.setValues({ scope: enabled ? { width: 12, edges } : scope });
		});
}

function corridor(streets: readonly Street[]): string[] {
	const interior = (edge: Street) => edge.open && edge.other >= 0;
	const start = streets.filter(interior).sort((first, last) => last.flow - first.flow)[0];
	if (!start) return [];
	const keys = [start.key];
	let node = start.to;
	while (keys.length < 3) {
		const next = node.links.find((edge) => interior(edge) && !keys.includes(edge.key));
		if (!next) break;
		keys.push(next.key);
		node = next.from === node ? next.to : next.from;
	}
	return keys;
}
