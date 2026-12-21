/** Mounts City Flow in #viewport with its two views and flow controls. */

import { City, type CityScene, Grid, Paths } from '#lib';
import { type CityViewer, mountCityViewer, requireLayer } from '../../city-viewer.ts';
import type { DistrictSettings } from './city-districts.ts';
import { addFlowControls, watchFlow } from './city-flow-controls.ts';

const views = {
	Overview: { eye: [43, 329, 200], target: [-8, 4, 0] },
	River: { eye: [34, 20, 48], target: [16, 3, 4] }
} as const;

/** Starts a scene in the shared shell. Export its one-time disposer from the editable script. */
export function createCityFlowLab(
	scene: CityScene,
	settings: DistrictSettings
): Promise<CityViewer> {
	return mountCityViewer(scene, {
		title: 'City Flow',
		views,
		setup(renderer, gui) {
			const city = requireLayer(scene, City);
			const nodes = {
				scene,
				city,
				grid: requireLayer(scene, Grid),
				paths: requireLayer(scene, Paths)
			};
			const metrics = watchFlow(city, renderer);
			addFlowControls(gui, renderer, nodes, settings, metrics);
			return metrics.update;
		}
	});
}
