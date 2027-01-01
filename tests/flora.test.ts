/** Headless contracts for Flora inputs, live cadence, ecology, plant physics and overlay teardown. */

import { expect, test } from 'bun:test';
import { Mesh, Scene, WebGPURenderer } from 'three/webgpu';
import {
	CityScene,
	ElasticWindSim,
	Envelope,
	Flora,
	grammars,
	PioneerWindSim,
	TreeMotionSim,
	XpbdCpuSolver
} from '#lib';
import { createCrownGeometry } from '#lib/gpu/flora/craft/crown-lobes.ts';
import { FloraOverlay } from '#lib/gpu/flora/flora-overlay.ts';
import { ShadowReceiver } from '#lib/gpu/shadow-receiver.ts';
import { ringContains } from '#lib/sim/flora/contracts/ring-geometry.ts';
import { tier } from './brutalist-audit.ts';
import {
	algaeOpeningShare,
	buildStreet,
	changedLayers,
	checkClimberBlossoms,
	checkSway,
	checkWaterStation,
	checkWideHallAtlas,
	inwardTriangles
} from './flora-audit.ts';

const { spectrum } = grammars;

function checkRuleCadenceAndIsolation(): void {
	const scene = new CityScene({ seed: 7 });
	const shell = new Envelope({
		name: 'shell',
		volume: { width: 18, depth: 12, height: 14 },
		...spectrum.resolve({ ...spectrum.presets['bent-pods'], chroma: 0.2 })
	});
	const flora = new Flora({ name: 'green' });
	scene.add(shell, flora);
	const before = flora.plan;
	shell.setValues(spectrum.resolve({ ...spectrum.presets['bent-pods'], chroma: 0.8 }));
	expect(flora.plan).toBe(before);
	shell.setValues(spectrum.resolve({ ...spectrum.presets['bent-pods'], bayWidth: 4.2 }));
	expect(flora.plan).not.toBe(before);

	const pair = new CityScene({ seed: 11 });
	const f2 = new Flora();
	pair.add(
		new Envelope({ volume: tier('-5,-5 -5,5 5,5 5,-5', 0, 7.2), roofs: true }),
		new Envelope({ name: 'env-0', volume: tier('12,-5 12,5 22,5 22,-5', 0, 7.2), roofs: true }),
		f2
	);
	for (const p of [f2.plan, (CityScene.fromJSON(pair.toJSON()).children.at(-1) as Flora).plan]) {
		expect([p.stats.buildings, p.hydrology.surfaces.size]).toEqual([2, 10]);
		expect(Math.abs(p.hydrology.massBalance.relativeError)).toBeLessThan(1e-6);
	}
	expect(() => {
		(f2.plan.surfaces.walls[0].jointPitch as number[])[0] = Number.NaN;
	}).toThrow(TypeError);
	f2.plan.hanging.meta[0] = Number.NaN;
	expect(
		f2.setValues({ blossoms: 0.4 }).plan.blossoms.hanging.clusters.every(Number.isFinite)
	).toBe(true);
}

test('saved inputs derive the same plants, live inputs keep the plan and edits stay local', () => {
	const { scene, flora, terrace } = buildStreet({ rainfall: 0.6, dayOfYear: 200, windDir: 80 });
	const saved = JSON.stringify(scene.toJSON());
	const restored = CityScene.fromJSON(JSON.parse(saved));
	expect(JSON.stringify(restored.toJSON())).toBe(saved);
	expect(flora.toJSON()).toMatchObject({ rainfall: 0.6, dayOfYear: 200, windDir: 80 });
	const { plan } = flora;
	const copy = (restored.children.at(-1) as Flora).plan;
	expect(copy.structuralKey).toBe(plan.structuralKey);
	for (const layer of ['climbing', 'pioneers', 'blossoms', 'tree'] as const)
		expect(copy[layer]).toEqual(plan[layer]);
	flora.setValues({ dayOfYear: 20, years: 3 });
	terrace.setValues({ params: { ...terrace.params, finish: 'solarpunk' } });
	expect(flora.plan).toBe(plan);
	expect(flora.growth.climbers).toBeLessThan(0.1);
	const pioneering = flora.setValues({ pioneers: 0.3 }).plan;
	expect(changedLayers(plan, pioneering)).toEqual(['pioneers']);
	const blooming = flora.setValues({ blossoms: 0.2 }).plan;
	expect(changedLayers(pioneering, blooming)).toEqual(['blossoms']);
	const dry = flora.setValues({ rainfall: 0.1 }).plan;
	for (const l of ['surfaces', 'hanging', 'deck', 'tree'] as const)
		expect(dry[l]).toBe(blooming[l]);
	const bad = [{ rainfall: 1.1 }, { years: 31 }, { dayOfYear: Number.NaN }, { bogus: 1 }, null];
	for (const patch of [...bad, { ecoHardware: 1 }]) {
		expect(() => new Flora(patch as never)).toThrow(RangeError);
		expect(() => flora.setValues(patch as never)).toThrow(RangeError);
	}
	const { style } = new FloraOverlay({ shadowReceiver: new ShadowReceiver() });
	for (const [k, v] of Object.entries({ style: 'neon', abstraction: -0.1, wind: 1.6, years: 31 }))
		expect(() => Object.assign(style, { [k]: v })).toThrow(RangeError);
	checkRuleCadenceAndIsolation();
});

test('plants grow on open lit surfaces, water is conserved and hardware stands clear', () => {
	const { flora, terrace } = buildStreet();
	const {
		plan,
		plan: { surfaces, hydrology, succession, hardware }
	} = flora;
	expect(plan.stats.skippedPartyWalls).toBe(3);
	for (const { key, origin, u, w, width, height, openings } of surfaces.walls) {
		expect(Math.max(...openings.map(({ v1 }) => v1))).toBeGreaterThan(height - 2);
		const [x, z] = [0, 2].map((a) => origin[a] + (u[a] * width) / 2 + w[a] * 0.5);
		const blocked = surfaces.occluders.filter(
			({ ring, bottomY, topY }) =>
				origin[1] + 1 > bottomY && origin[1] + 1 < topY && ringContains(ring, x, z)
		);
		expect(blocked).toEqual([]);
		if (w[2] > -0.99)
			expect(Math.max(...(hydrology.surfaces.get(key)?.sunlight.data ?? []))).toBeGreaterThan(0);
	}
	for (const { key } of surfaces.decks)
		expect(hydrology.surfaces.get(key)?.sunlight.data.some((v) => v > 0)).toBe(true);
	expect(hydrology.massBalance.inputLiters).toBeGreaterThan(0);
	expect(Math.abs(hydrology.massBalance.relativeError)).toBeLessThan(1e-6);
	expect(Math.max(...succession.cohorts.map(({ birthYear }) => birthYear))).toBeWithin(10, 30.01);
	expect(succession.shannonIndex).toBeGreaterThan(1);
	checkClimberBlossoms(plan);
	checkWaterStation(plan, terrace);
	expect(hardware.items.map(({ kind }) => kind)).toEqual(
		expect.arrayContaining(['trellis', 'habitat', 'pergola', 'tree-pit'])
	);
	const bare = flora.setValues({ ecoHardware: false }).plan.hardware;
	expect([bare.items, bare.cisterns]).toEqual([[], []]);
	for (const form of ['puff', 'dome'] as const)
		expect(inwardTriangles(createCrownGeometry(form))).toBe(0);
	checkWideHallAtlas();
	expect(algaeOpeningShare()).toBeLessThan(0.5);
});

test('plants sway within bounds and settle, and the overlay reuses and releases its buffers', () => {
	const { scene, flora } = buildStreet();
	const { hanging, deck, tree, pioneers } = flora.plan;
	const strands = new XpbdCpuSolver(hanging);
	checkSway(
		strands,
		strands.positions,
		Math.max(...hanging.meta.filter((_, i) => i % 16 === 3)) * 2
	);
	const sims = [
		new ElasticWindSim(deck.bodies),
		new TreeMotionSim(tree),
		new PioneerWindSim(pioneers)
	];
	for (const sim of sims) checkSway(sim, sim.motion, 3);
	const renderer = new WebGPURenderer({ canvas: {} as HTMLCanvasElement });
	const overlay = new FloraOverlay({ shadowReceiver: new ShadowReceiver() });
	const stage = new Scene();
	overlay.sync(renderer, stage, scene);
	const meshes: Mesh[] = [];
	stage.traverse((n) => void (n instanceof Mesh && meshes.push(n)));
	const planted = new Map(meshes.map((m) => [m.name, m.geometry]));
	const uploads = () => meshes.filter((m) => planted.get(m.name) !== m.geometry).map((m) => m.name);
	flora.setValues({ dayOfYear: 300, years: 8 });
	overlay.sync(renderer, stage, scene);
	expect(uploads()).toEqual([]);
	flora.setValues({ pioneers: 0.3 });
	overlay.sync(renderer, stage, scene);
	expect(uploads().sort()).toEqual(['flora-lichens', 'flora-mosses', 'flora-tufts']);
	const releases: string[] = [];
	for (const { name, geometry } of meshes)
		geometry.addEventListener('dispose', () => releases.push(name));
	overlay.dispose();
	overlay.dispose();
	expect(releases.sort()).toEqual(meshes.map((m) => m.name).sort());
	expect(stage.children).toHaveLength(0);
});
