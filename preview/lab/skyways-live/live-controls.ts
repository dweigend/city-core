/** Binds closed-loop playback, demand scaling, replay verification, and A8 style to lil-gui. */

import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import type { CityRenderer, Skyways, SkywaysStyle } from '#lib';
import type { LiveTickOutput } from './live-sim.ts';

/** Closed loop between the simulated host and the live Skyways layer. */
export interface LiveLoop {
	readonly skyways: Skyways;
	/** Runs a tick at a fixed pace while true. */
	playing: boolean;
	readonly lastOutput: LiveTickOutput | undefined;
	stepOnce(): void;
	reset(): void;
	setDemand(scale: number): void;
}

const colorModes: SkywaysStyle['colorMode'][] = ['load', 'material', 'grade', 'layer'];

/** Mounts live loop controls and returns a per-frame metrics refresh callback. */
export function mountLiveControls(gui: GUI, renderer: CityRenderer, loop: LiveLoop): () => void {
	addLoopFolder(gui, loop);
	const { skywaysStyle: style } = renderer;
	const folder = gui.addFolder('Skyways Style (A8)');
	folder.add(style, 'colorMode', colorModes).name('Color mode');
	folder.add(style, 'opacity', 0.1, 1, 0.05).name('Opacity');
	folder.add(style, 'cores').name('Show cores');
	folder.add(style, 'ports').name('Show ports');
	return addMetricsFolder(gui, renderer, loop);
}

function addLoopFolder(gui: GUI, loop: LiveLoop): void {
	const actions = {
		demand: 1,
		step5: () => {
			for (let i = 0; i < 5; i++) loop.stepOnce();
		}
	};
	const folder = gui.addFolder('Live Host Loop');
	folder.add(loop, 'playing').name('Auto-tick');
	folder
		.add(actions, 'demand', 0.5, 2.5, 0.25)
		.name('Demand scale')
		.onChange((scale: number) => loop.setDemand(scale));
	folder.add(loop, 'stepOnce').name('Step 1 tick');
	folder.add(actions, 'step5').name('Step 5 ticks');
	folder.add(loop, 'reset').name('Reset (tick 0)');
}

function addMetricsFolder(gui: GUI, renderer: CityRenderer, loop: LiveLoop): () => void {
	const m = {
		tick: '0',
		activeLinks: '0',
		skyTrips: '0',
		meanDist: '0 m',
		auditHits: '0',
		geoRev: '0',
		loadRev: '0',
		draws: '0'
	};
	const folder = gui.addFolder('Live Metrics');
	const ctrls = Object.keys(m).map((k) => folder.add(m, k as keyof typeof m).disable());
	let lastGeoRev = -1;
	return () => {
		const plan = loop.skyways.plan;
		const out = loop.lastOutput;
		if (plan.revision !== lastGeoRev) {
			lastGeoRev = plan.revision;
			m.auditHits = String(auditCount(loop.skyways));
		}
		m.tick = String(out?.tick ?? 0);
		m.activeLinks = String(out?.activeLinks ?? 0);
		m.skyTrips = `${out?.skyTrips ?? 0}/${out?.tripsRouted ?? 0}`;
		m.meanDist = `${(out?.meanDist ?? 0).toFixed(1)} m`;
		m.geoRev = String(plan.revision);
		m.loadRev = String(plan.loadRevision);
		m.draws = String(renderer.stats.drawCalls);
		for (const ctrl of ctrls) ctrl.updateDisplay();
	};
}

/** Sum of all violations; a sound plan shows zero. */
function auditCount(skyways: Skyways): number {
	return Object.values(skyways.audit()).reduce((sum, hits) => sum + hits, 0);
}
