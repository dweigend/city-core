/** Mounts the CPU massing and ports lab inside #viewport with live lil-gui controls. */

import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { City, type CityRenderer, type CityScene, Paths, type PortKind } from '#lib';
import { type CityViewer, mountCityViewer, requireLayer } from '../../city-viewer.ts';

const views = {
	Overview: { eye: [145, 165, 175], target: [-6, 16, 0] },
	'Close-Up': { eye: [28, 42, 92], target: [4, 14, 34] }
} as const;

/** Mounts a CityScene with active massing and derived ports. Export dispose from the script. */
export function createCityPortsLab(scene: CityScene): Promise<CityViewer> {
	return mountCityViewer(scene, {
		title: 'City Massing & Ports',
		views,
		setup(renderer, gui) {
			renderer.cityStyle.ports = true;
			return addControls(
				gui,
				renderer,
				scene,
				requireLayer(scene, City),
				requireLayer(scene, Paths)
			);
		}
	});
}

function addControls(
	gui: GUI,
	renderer: CityRenderer,
	scene: CityScene,
	city: City,
	paths: Paths
): () => void {
	const state = {
		minFloors: city.massing?.minFloors ?? 2,
		maxFloors: city.massing?.maxFloors ?? 14,
		setbacks: city.massing?.setbacks ?? true,
		showPorts: renderer.cityStyle.ports,
		reroll: () => scene.reroll()
	};
	const applyMassing = () => {
		if (state.maxFloors < state.minFloors) state.maxFloors = state.minFloors;
		city.setValues({
			massing: { minFloors: state.minFloors, maxFloors: state.maxFloors, setbacks: state.setbacks }
		});
	};
	const folder = gui.addFolder('Massing & Ports');
	folder.add(state, 'minFloors', 1, 10, 1).name('Min floors').onChange(applyMassing);
	folder.add(state, 'maxFloors', 2, 24, 1).name('Max floors').onChange(applyMassing);
	folder.add(state, 'setbacks').name('Setbacks').onChange(applyMassing);
	folder
		.add(state, 'showPorts')
		.name('Show ports')
		.onChange((value: boolean) => {
			renderer.cityStyle.ports = value;
		});
	folder.add(state, 'reroll').name('Reroll seed');
	return addMetrics(gui, city, paths, renderer);
}

function addMetrics(gui: GUI, city: City, paths: Paths, renderer: CityRenderer): () => void {
	const counts = {
		units: '0',
		tiers: '0',
		doors: '0',
		decks: '0',
		roofs: '0',
		cores: '0',
		ground: '0',
		draws: '0'
	};
	const folder = gui.addFolder('Metrics');
	const controllers = Object.keys(counts).map((key) =>
		folder.add(counts, key as keyof typeof counts).disable()
	);
	return () => {
		const snap = city.snapshot;
		const byKind = (kind: PortKind) => snap.ports.filter((port) => port.kind === kind).length;
		counts.units = String(snap.units.length);
		counts.tiers = String(snap.units.reduce((sum, unit) => sum + unit.tiers.length, 0));
		counts.doors = String(byKind('door'));
		counts.decks = String(byKind('deck'));
		counts.roofs = String(byKind('roof'));
		counts.cores = String(byKind('core'));
		counts.ground = String(paths.plan.ports.length);
		counts.draws = String(renderer.stats.drawCalls);
		for (const controller of controllers) controller.updateDisplay();
	};
}
