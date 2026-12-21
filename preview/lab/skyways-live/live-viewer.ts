/** Mounts the coordinate-free closed-loop Skyways Live lab inside #viewport. */

import { type CityScene, Skyways } from '#lib';
import { type CityViewer, mountCityViewer, requireLayer } from '../../city-viewer.ts';
import { type LiveLoop, mountLiveControls } from './live-controls.ts';
import { LiveSkywayHost, type LiveTickOutput } from './live-sim.ts';

/** Pause between automatic ticks in milliseconds. */
const tickMs = 650;
const views = {
	Overview: { eye: [145, 155, 170], target: [-6, 18, 0] },
	'Close-Up': { eye: [-18, 62, 42], target: [-72, 34, -14] }
} as const;

/** Mounts a CityScene wired to the deterministic coordinate-free LiveSkywayHost (PR 6). */
export function createSkywaysLiveLab(scene: CityScene, initialTicks = 8): Promise<CityViewer> {
	return mountCityViewer(scene, {
		title: 'Skyways Live',
		views,
		setup(renderer, gui) {
			renderer.skywaysStyle.colorMode = 'load';
			renderer.skywaysStyle.cores = true;
			const loop = createLoop(requireLayer(scene, Skyways), scene.seed);
			for (let i = 0; i < initialTicks; i++) loop.stepOnce();
			const updateMetrics = mountLiveControls(gui, renderer, loop);
			let lastTick = performance.now();
			return (now) => {
				if (loop.playing && now - lastTick >= tickMs) {
					lastTick = now;
					loop.stepOnce();
				}
				updateMetrics();
			};
		}
	});
}

function createLoop(skyways: Skyways, seed: number): LiveLoop {
	const child = skyways.children.find(({ name }) => name === 'live');
	const layer = child instanceof Skyways ? child : skyways;
	const sim = new LiveSkywayHost(skyways.topology, seed);
	let lastOutput: LiveTickOutput | undefined;
	return {
		skyways,
		playing: true,
		stepOnce() {
			lastOutput = applyTick(sim, layer);
		},
		reset() {
			sim.reset();
			layer.setValues({ requests: [], loads: [] });
			lastOutput = undefined;
		},
		setDemand: (scale) => sim.setDemandScale(scale),
		get lastOutput() {
			return lastOutput;
		}
	};
}

function applyTick(sim: LiveSkywayHost, liveLayer: Skyways): LiveTickOutput {
	const out = sim.step(liveLayer.reports);
	if (out.structureChanged) liveLayer.setValues({ requests: out.requests, loads: out.loads });
	else liveLayer.setValues({ loads: out.loads });
	return out;
}
