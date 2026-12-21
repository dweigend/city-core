/** Mounts the Skyways Core lab inside #viewport with live lil-gui controls. */

import { type CityScene, Skyways } from '#lib';
import { type CityViewer, mountCityViewer, requireLayer } from '../../city-viewer.ts';
import { mountSkywaysControls } from './skyways-controls.ts';

const views = {
	Overview: { eye: [145, 155, 170], target: [-6, 18, 0] },
	'Close-Up': { eye: [-18, 62, 42], target: [-72, 34, -14] },
	'Low Deck': { eye: [-34, 42, 22], target: [-74, 30, -14] }
} as const;

/** Mounts a CityScene with Skyways inside #viewport. Export dispose from the editable script. */
export function createSkywaysLab(scene: CityScene): Promise<CityViewer> {
	return mountCityViewer(scene, {
		title: 'Skyways Core',
		views,
		setup(renderer, gui) {
			renderer.skywaysStyle.cores = true;
			return mountSkywaysControls({ gui, renderer, scene, skyways: requireLayer(scene, Skyways) });
		}
	});
}
