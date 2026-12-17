/** Binds closed-loop playback, demand scaling, replay verification, and A8 style to lil-gui. */

import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import {
	auditSkywayPlan,
	type City,
	type CityRenderer,
	createClearanceWorld,
	type Paths,
	type Skyways,
	type SkywaysStyle,
	type Terrain
} from '#lib';
import type { LiveTickOutput } from './live-sim.ts';

/** Minimal orbit handle exposed to the live Skyways controls. */
export interface LiveOrbit {
	view: 'Overview' | 'Close-Up';
	place(): void;
}

/** Control hooks supplied by live-viewer.ts to drive the closed-loop host. */
export interface LiveControlsHost {
	readonly gui: GUI;
	readonly renderer: CityRenderer;
	readonly skyways: Skyways;
	readonly city: City;
	readonly paths: Paths;
	readonly terrain?: Terrain;
	readonly orbit: LiveOrbit;
	playing: boolean;
	stepOnce(): LiveTickOutput;
	resetLoop(): void;
	setDemand(scale: number): void;
	lastOutput(): LiveTickOutput | undefined;
}

const colorModes: SkywaysStyle['colorMode'][] = ['load', 'material', 'grade', 'layer'];

/** Mounts live loop controls and returns a per-frame metrics refresh callback. */
export function mountLiveControls(host: LiveControlsHost): () => void {
	host.gui
		.add(host.orbit, 'view', ['Overview', 'Close-Up'])
		.name('View')
		.onChange(host.orbit.place);
	addLoopFolder(host);
	addStyleFolder(host);
	return addMetricsFolder(host);
}

function addLoopFolder(host: LiveControlsHost): void {
	const state = {
		playing: host.playing,
		demand: 1,
		step1: () => host.stepOnce(),
		step5: () => {
			for (let i = 0; i < 5; i++) host.stepOnce();
		},
		reset: () => host.resetLoop()
	};
	const folder = host.gui.addFolder('Live Host Loop');
	folder
		.add(state, 'playing')
		.name('Auto-tick')
		.onChange((v: boolean) => {
			host.playing = v;
		});
	folder
		.add(state, 'demand', 0.5, 2.5, 0.25)
		.name('Demand scale')
		.onChange((v: number) => host.setDemand(v));
	folder.add(state, 'step1').name('Step 1 tick');
	folder.add(state, 'step5').name('Step 5 ticks');
	folder.add(state, 'reset').name('Reset (tick 0)');
}

function addStyleFolder(host: LiveControlsHost): void {
	const style = host.renderer.skywaysStyle;
	const state = {
		colorMode: style.colorMode,
		opacity: style.opacity,
		cores: style.cores,
		ports: style.ports
	};
	const folder = host.gui.addFolder('Skyways Style (A8)');
	folder
		.add(state, 'colorMode', colorModes)
		.name('Color mode')
		.onChange((v: SkywaysStyle['colorMode']) => {
			style.colorMode = v;
		});
	folder
		.add(state, 'opacity', 0.1, 1, 0.05)
		.name('Opacity')
		.onChange((v: number) => {
			style.opacity = v;
		});
	folder
		.add(state, 'cores')
		.name('Show cores')
		.onChange((v: boolean) => {
			style.cores = v;
		});
	folder
		.add(state, 'ports')
		.name('Show ports')
		.onChange((v: boolean) => {
			style.ports = v;
		});
}

function addMetricsFolder(host: LiveControlsHost): () => void {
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
	const folder = host.gui.addFolder('Live Metrics');
	const ctrls = Object.keys(m).map((k) => folder.add(m, k as keyof typeof m).disable());
	let lastGeoRev = -1;
	return () => {
		const plan = host.skyways.plan;
		const out = host.lastOutput();
		if (plan.revision !== lastGeoRev) {
			lastGeoRev = plan.revision;
			m.auditHits = String(auditCount(host.skyways, host.city, host.paths, host.terrain));
		}
		m.tick = String(out?.tick ?? 0);
		m.activeLinks = String(out?.activeLinks ?? 0);
		m.skyTrips = `${out?.skyTrips ?? 0}/${out?.tripsRouted ?? 0}`;
		m.meanDist = `${(out?.meanDist ?? 0).toFixed(1)} m`;
		m.geoRev = String(plan.revision);
		m.loadRev = String(plan.loadRevision);
		m.draws = String(host.renderer.stats.drawCalls);
		for (const ctrl of ctrls) ctrl.updateDisplay();
	};
}

function auditCount(skyways: Skyways, city: City, paths: Paths, terrain?: Terrain): number {
	const surface = terrain?.currentSurface();
	if (!surface) return 0;
	const world = createClearanceWorld(
		city.snapshot.units,
		surface,
		paths.plan,
		terrain ? terrain.size * 0.5 : Infinity
	);
	const audit = auditSkywayPlan(world, skyways.plan, skyways.headroom, skyways.clashGap);
	return (
		audit.waterHits + audit.buildingHits + audit.terrainHits + audit.streetHits + audit.clashes
	);
}
