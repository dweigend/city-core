/** Binds Skyways structure edits, A8 style uniforms, live load pulsing, and audit readouts to lil-gui. */

import type { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import type { CityRenderer, CityScene, Skyways, SkywaysStyle } from '#lib';

interface LabTargets {
	readonly gui: GUI;
	readonly renderer: CityRenderer;
	readonly scene: CityScene;
	readonly skyways: Skyways;
}

const colorModes: SkywaysStyle['colorMode'][] = ['material', 'grade', 'load', 'layer'];

/** Populates the Skyways lab GUI and returns a per-frame metrics refresh callback. */
export function mountSkywaysControls(targets: LabTargets): () => void {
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
	const cut = { active: style.sectionY !== null, height: 28 };
	const applyCut = () => {
		style.sectionY = cut.active ? cut.height : null;
	};
	const folder = gui.addFolder('Skyways Style (A8)');
	folder.add(style, 'visible').name('Visible');
	folder.add(cut, 'active').name('Section Y cut').onChange(applyCut);
	folder.add(cut, 'height', 6, 60, 1).name('Section Y (m)').onChange(applyCut);
	folder.add(style, 'cores').name('Show cores');
	folder.add(style, 'ports').name('Show ports');
	folder.add(style, 'opacity', 0.1, 1, 0.05).name('Opacity');
	folder.add(style, 'colorMode', colorModes).name('Color mode');
	folder.add({ pulse: createLoadPulser(skyways) }, 'pulse').name('Pulse loads (A8)');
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
	const { gui, renderer, skyways } = targets;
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
			counts.auditHits = String(auditCount(skyways));
		}
		counts.geoRev = String(plan.revision);
		counts.loadRev = String(plan.loadRevision);
		counts.draws = String(renderer.stats.drawCalls);
		for (const ctrl of ctrls) ctrl.updateDisplay();
	};
}

/** Sum of all violations; a sound plan shows zero. */
function auditCount(skyways: Skyways): number {
	return Object.values(skyways.audit()).reduce((sum, hits) => sum + hits, 0);
}
