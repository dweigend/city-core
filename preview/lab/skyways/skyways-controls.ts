/** Binds Skyways structure edits, A8 style uniforms, live load pulsing, and audit readouts to lil-gui. */

import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import {
	auditSkywayPlan,
	type City,
	type CityRenderer,
	type CityScene,
	createClearanceWorld,
	type Paths,
	type Skyways,
	type SkywaysStyle,
	type Terrain
} from '#lib';

/** Minimal orbit handle exposed to the Skyways lab controls. */
export interface SkywaysOrbit {
	view: 'Overview' | 'Close-Up' | 'Low Deck';
	place(): void;
}

interface LabTargets {
	readonly gui: GUI;
	readonly renderer: CityRenderer;
	readonly scene: CityScene;
	readonly skyways: Skyways;
	readonly city: City;
	readonly paths: Paths;
	readonly terrain?: Terrain;
	readonly orbit: SkywaysOrbit;
}

const colorModes: SkywaysStyle['colorMode'][] = ['material', 'grade', 'load', 'layer'];

/** Populates the Skyways lab GUI and returns a per-frame metrics refresh callback. */
export function mountSkywaysControls(targets: LabTargets): () => void {
	targets.gui
		.add(targets.orbit, 'view', ['Overview', 'Close-Up', 'Low Deck'])
		.name('View')
		.onChange(targets.orbit.place);
	addStructureFolder(targets);
	addStyleFolder(targets);
	return addMetricsFolder(targets);
}

function addStructureFolder({ gui, scene, skyways }: LabTargets): void {
	const second = skyways.children[1] as Skyways | undefined;
	const saved = second?.requests ?? [];
	const state = {
		width: skyways.width,
		maxGrade: skyways.maxGrade,
		headroom: skyways.headroom,
		secondaryLayer: true,
		reroll: () => scene.reroll()
	};
	const folder = gui.addFolder('Skyways (Structure)');
	folder
		.add(state, 'width', 1.5, 5, 0.1)
		.name('Width (m)')
		.onChange((width: number) => skyways.setValues({ width }));
	folder
		.add(state, 'maxGrade', 0.03, 0.1, 0.005)
		.name('Max grade')
		.onChange((maxGrade: number) => skyways.setValues({ maxGrade }));
	folder
		.add(state, 'headroom', 2.6, 5, 0.2)
		.name('Headroom (m)')
		.onChange((headroom: number) => skyways.setValues({ headroom }));
	if (second) {
		folder
			.add(state, 'secondaryLayer')
			.name('Layer 2 active')
			.onChange((on: boolean) => {
				second.setValues({ requests: on ? saved : [] });
			});
	}
	folder.add(state, 'reroll').name('Reroll seed');
}

function addStyleFolder({ gui, renderer, skyways }: LabTargets): void {
	const style = renderer.skywaysStyle;
	const state = {
		visible: style.visible,
		opacity: style.opacity,
		colorMode: style.colorMode,
		sectionCut: style.sectionY !== null,
		sectionY: 28,
		cores: style.cores,
		ports: style.ports,
		pulseLoads: createLoadPulser(skyways)
	};
	const folder = gui.addFolder('Skyways Style (A8)');
	bindStyleSwitches(folder, style, state);
	folder
		.add(state, 'opacity', 0.1, 1, 0.05)
		.name('Opacity')
		.onChange((v: number) => {
			style.opacity = v;
		});
	folder
		.add(state, 'colorMode', colorModes)
		.name('Color mode')
		.onChange((v: SkywaysStyle['colorMode']) => {
			style.colorMode = v;
		});
	folder
		.add(state, 'sectionY', 6, 60, 1)
		.name('Section Y (m)')
		.onChange((y: number) => {
			if (state.sectionCut) style.sectionY = y;
		});
	folder.add(state, 'pulseLoads').name('Pulse loads (A8)');
}

function bindStyleSwitches(
	folder: GUI,
	style: SkywaysStyle,
	state: { visible: boolean; sectionCut: boolean; sectionY: number; cores: boolean; ports: boolean }
): void {
	folder
		.add(state, 'visible')
		.name('Visible')
		.onChange((v: boolean) => {
			style.visible = v;
		});
	folder
		.add(state, 'sectionCut')
		.name('Section Y cut')
		.onChange((on: boolean) => {
			style.sectionY = on ? state.sectionY : null;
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

function createLoadPulser(skyways: Skyways): () => void {
	let phase = 0;
	return () => {
		phase += 1;
		const target =
			(skyways.children.find((c) => c instanceof Object && (c as Skyways).loads?.length) as
				| Skyways
				| undefined) ?? skyways;
		const updated = target.loads.map((load, i) => ({
			...load,
			used: Math.round(load.capacity * (0.15 + 0.85 * Math.abs(Math.sin(phase * 0.9 + i * 0.7))))
		}));
		target.setValues({ loads: updated });
	};
}

function addMetricsFolder(targets: LabTargets): () => void {
	const { gui, renderer, skyways, city, paths, terrain } = targets;
	const counts = {
		runs: '0',
		patches: '0',
		cores: '0',
		feasible: '0',
		rejected: '0',
		auditHits: '0',
		geoRev: '0',
		loadRev: '0',
		draws: '0'
	};
	const folder = gui.addFolder('Metrics');
	const ctrls = Object.keys(counts).map((k) =>
		folder.add(counts, k as keyof typeof counts).disable()
	);
	let lastGeoRev = -1;
	return () => {
		const plan = skyways.plan;
		if (plan.revision !== lastGeoRev) {
			lastGeoRev = plan.revision;
			const feasible = plan.reports.filter((r) => r.feasible).length;
			counts.runs = String(plan.layers.reduce((sum, l) => sum + l.runs.length, 0));
			counts.patches = String(plan.layers.reduce((sum, l) => sum + l.patches.length, 0));
			counts.cores = String(plan.layers.reduce((sum, l) => sum + l.cores.length, 0));
			counts.feasible = String(feasible);
			counts.rejected = String(plan.reports.length - feasible);
			counts.auditHits = String(auditCount(skyways, city, paths, terrain));
		}
		counts.geoRev = String(plan.revision);
		counts.loadRev = String(plan.loadRevision);
		counts.draws = String(renderer.stats.drawCalls);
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
