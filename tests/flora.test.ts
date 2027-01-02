/** Headless contracts for Flora: roundtrip, parameter cadence, ecology, free ground, and wind. */

import { expect, test } from 'bun:test';
import * as core from '#lib';
import { ringContains } from '#lib/sim/flora/contracts/ring-geometry.ts';

const { CityNode, CityScene, ElasticWindSim, Envelope, EnvelopeSet, Flora } = core;
const { floraParameters, grammars, PioneerWindSim, Terrain, TreeMotionSim } = core;
const { windField, XpbdCpuSolver } = core;
type Role = 'street' | 'party' | 'side' | 'court';
const { eco, historic, recipes, spectrum } = grammars;
const FRAME = 1 / 60;
const MAX_SETTLING = 3600;

function tier(outline: string, bottomY: number, topY: number, edgeRoles?: readonly Role[]) {
	const ring = outline.split(' ').map((p) => p.split(',').map(Number) as [number, number]);
	return { ring, bottomY, topY, ...(edgeRoles && { edgeRoles }) };
}

function buildStreet(options: core.FloraOptions = {}) {
	const west = {
		tiers: [
			tier('-20,-5 -20,5 -10,5 -10,-5', 0, 7.2, ['side', 'street', 'party', 'court']),
			tier('-20,-5 -20,1 -10,1 -10,-5', 7.2, 14.4, ['side', 'street', 'party', 'court'])
		]
	};
	const center = tier('-10,-5 -10,5 0,5 0,-5', 0, 14.4, ['party', 'street', 'side', 'court']);
	const east = tier('10,-6 10,6 26,6 26,-6', 0, 10.2);
	const wave = { roofs: true, floorHeight: 3.4, ...eco.resolve('wave-terrace') };
	const terrace = new Envelope({ name: 'east', volume: east, ...wave });
	const flora = new Flora({ name: 'greening', ...options });
	const roofs = { roofs: true, floorHeight: 3.6 };
	const scene = new CityScene({ seed: 42 }).add(
		new Envelope({ name: 'west', volume: west, ...roofs, ...recipes.resolve('limestone-classic') }),
		new Envelope({ name: 'center', volume: center, ...roofs, ...historic.resolve() }),
		terrace,
		flora
	);
	return { scene, flora, terrace };
}

function changedLayers(before: core.FloraPlan, after: core.FloraPlan): string[] {
	const { stats: _s, structuralKey: _k, revisions: _r, ...layers } = before;
	return Object.entries(layers).flatMap(([n, l]) => (l === Reflect.get(after, n) ? [] : n));
}

function checkSway(sim: Pick<core.ElasticWindSim, 'step'>, values: Float32Array, limit: number) {
	const [storm, calm] = [1.5, 0].map((strength) => windField({ strength }));
	const rest = values.slice();
	let active = true;
	for (let frame = 0; frame < 60; frame++) active &&= sim.step(FRAME, storm);
	const shift = values.reduce((max, value, i) => Math.max(max, Math.abs(value - rest[i])), 0);
	let frames = 0;
	while (frames < MAX_SETTLING && sim.step(FRAME, calm)) frames++;
	const ok = [
		active,
		values.every(Number.isFinite),
		shift > 0.01 && shift < limit,
		frames < MAX_SETTLING
	];
	expect(ok).toEqual([true, true, true, true]);
}

test('Flora roundtrips deterministically and isolates live edits', () => {
	const { scene, flora, terrace } = buildStreet({ rainfall: 0.6, dayOfYear: 200, windDir: 80 });
	const saved = JSON.stringify(scene.toJSON());
	const restored = CityScene.fromJSON(JSON.parse(saved));
	expect(JSON.stringify(restored.toJSON())).toBe(saved);
	const { plan } = flora;
	const copy = (restored.children.at(-1) as Flora).plan;
	expect([copy.structuralKey, copy.climbing]).toEqual([plan.structuralKey, plan.climbing]);
	flora.setValues({ dayOfYear: 20, years: 3 });
	terrace.setValues({ params: { ...terrace.params, finish: 'solarpunk' } });
	expect(flora.plan).toBe(plan);
	expect(flora.growth.climbers).toBeLessThan(0.1);
	const bad = [{ rainfall: 1.1 }, { years: 31 }, { dayOfYear: Number.NaN }, { bogus: 1 }, null];
	for (const patch of bad) {
		expect(() => new Flora(patch as never)).toThrow(RangeError);
		expect(() => flora.setValues(patch as never)).toThrow(RangeError);
	}
});

test('Flora parameter and Envelope cadences dirty only the expected plan layers', () => {
	const shell = new Envelope({
		name: 'shell',
		volume: { width: 18, depth: 12, height: 14 },
		...spectrum.resolve({ ...spectrum.presets['bent-pods'], chroma: 0.2 })
	});
	const green = new Flora({ name: 'green' });
	const meadow = new Flora({ groundX: 20, groundZ: -8, groundWidth: 12, groundDepth: 12 });
	new CityScene({ seed: 5 }).add(shell, green);
	const before = green.plan;
	shell.setValues(spectrum.resolve({ ...spectrum.presets['bent-pods'], chroma: 0.8 }));
	expect(green.plan).toBe(before);
	shell.setValues(spectrum.resolve({ ...spectrum.presets['bent-pods'], bayWidth: 4.2 }));
	expect(green.plan).not.toBe(before);
	for (const [key, { cadence }] of Object.entries(floraParameters)) {
		const target = key.startsWith('ground') ? meadow : green;
		const prev = target.plan;
		const value = target[key as keyof core.FloraInputs];
		const layers = changedLayers(
			prev,
			target.setValues({ [key]: typeof value === 'number' ? value * 0.5 : !value }).plan
		);
		const isLayout = layers.includes('surfaces') || layers.includes('hydrology');
		expect([key, layers.length > 0, isLayout]).toEqual([
			key,
			cadence !== 'uniform',
			cadence === 'layout'
		]);
	}
});

test('plants skip party walls, conserve water, face outward, and isolate cached arrays', () => {
	const { flora } = buildStreet();
	const { surfaces, hydrology, climbing, blossoms, hanging } = flora.plan;
	expect(flora.plan.stats.skippedPartyWalls).toBe(3);
	expect(hydrology.massBalance.inputLiters).toBeGreaterThan(0);
	expect(Math.abs(hydrology.massBalance.relativeError)).toBeLessThan(1e-6);
	let badBlossoms = 0;
	for (let i = 0; i < blossoms.climbing.count; i++) {
		const [host, , heading, , species] = blossoms.climbing.clusters.subarray(i * 12, i * 12 + 5);
		const [nx, , nz] = climbing.meta.subarray(host * 12, host * 12 + 3);
		if (Math.cos(heading) * nx + Math.sin(heading) * nz <= 0 || species !== climbing.species[host])
			badBlossoms++;
	}
	expect([blossoms.climbing.count > 50, badBlossoms]).toEqual([true, 0]);
	expect(() => {
		(surfaces.walls[0].jointPitch as number[])[0] = Number.NaN;
	}).toThrow(TypeError);
	hanging.meta[0] = Number.NaN;
	expect(
		flora.setValues({ blossoms: 0.4 }).plan.blossoms.hanging.clusters.every(Number.isFinite)
	).toBe(true);
	const bare = flora.setValues({ ecoHardware: false }).plan.hardware;
	expect([bare.items, bare.cisterns]).toEqual([[], []]);
});

test('free ground follows Terrain around water and buildings', () => {
	const ground = { groundX: 20, groundZ: -8, groundWidth: 24, groundDepth: 14 };
	const meadow = new Flora({ name: 'meadow', ...ground });
	const scene = new CityScene({ seed: 5 }).add(meadow);
	const flatCount = meadow.plan.deck.tussockCount;
	const copy = CityScene.fromJSON(JSON.parse(JSON.stringify(scene.toJSON()))).children[0] as Flora;
	expect([copy.plan.structuralKey, copy.plan.deck]).toEqual([
		meadow.plan.structuralKey,
		meadow.plan.deck
	]);
	const river = { relief: 0.6, runoff: 0.6, sea: 0, sinuosity: 1, mobility: 1 };
	const terrain = new Terrain({ size: 64, ...river });
	const block = tier('16,-12 16,-4 24,-4 24,-12', -50, 60);
	scene.add(terrain, new Envelope({ name: 'block', volume: block }));
	const { tussocks, tussockCount } = meadow.plan.deck;
	let badRoots = 0;
	for (let i = 0; i < tussockCount; i++) {
		const [x, y, z] = tussocks.subarray(i * 8, i * 8 + 3);
		const wet = terrain.waterAt(x, z) !== null || ringContains(block.ring, x, z);
		if (Math.abs(y - terrain.heightAt(x, z)) >= 0.1 || wet) badRoots++;
	}
	expect([tussockCount > 0 && tussockCount < flatCount, badRoots]).toEqual([true, 0]);
	const settled = meadow.plan;
	scene.tick(1);
	expect(meadow.plan).toBe(settled);
});

test('grouped Envelopes and EnvelopeSet prototypes green at world poses, and capped ones still block', () => {
	const shell = { volume: { width: 12, depth: 8, height: 9 }, roofs: true, facade: 'historic' };
	const pose = { position: [200, 1, -4], rotationY: Math.PI / 2, ground: 'terrain' } as const;
	const house = new Envelope({ ...shell, ...pose, capRole: 'joint' });
	const [hill, green] = [new Terrain({ size: 64, relief: 20 }), new Flora()];
	const world = new CityScene().add(hill, new CityNode().add(house), green);
	const [x, y, z] = house.worldPosition;
	world.add(
		new EnvelopeSet({
			placements: [{ prototype: 'a', position: [x, y, z], rotationY: Math.PI / 2 }]
		}).add(new Envelope({ name: 'a', ...shell }))
	);
	const reach = green.plan.surfaces.walls.map(({ origin, w }) =>
		Math.round((origin[0] - x) * w[0] + (origin[2] - z) * w[2])
	);
	expect(reach.sort()).toEqual([4, 4, 4, 4, 6, 6, 6, 6]);
	const placements = Array.from({ length: 70 }, (_, i) => {
		return { prototype: 'box', position: [i === 69 ? 0 : (i + 2) * 30, 0, 0] as const };
	});
	const box = new Envelope({ name: 'box', volume: { width: 12, depth: 12, height: 8 } });
	const meadow = new Flora({ groundWidth: 24, groundDepth: 24, trees: 1 });
	const capped = new Flora();
	new CityScene({ seed: 7 }).add(new EnvelopeSet({ placements }).add(box), meadow, capped);
	const { grounds, treeSlots, occluders } = meadow.plan.surfaces;
	const inside = treeSlots.filter(({ position: [x, , z] }) => Math.abs(x) < 6 && Math.abs(z) < 6);
	const { stats, surfaces } = capped.plan;
	const counts = [stats.buildings, surfaces.occluders.length, occluders.length];
	expect([...counts, grounds[0].obstacles.length]).toEqual([64, 70, 70, 1]);
	expect([treeSlots.length > 0, inside]).toEqual([true, []]);
});

test('headless wind solvers sway within bounds in storm and settle in calm', () => {
	const { hanging, deck, tree, pioneers } = buildStreet().flora.plan;
	const strands = new XpbdCpuSolver(hanging);
	checkSway(
		strands,
		strands.positions,
		Math.max(...hanging.meta.filter((_, i) => i % 16 === 3)) * 2
	);
	for (const sim of [
		new ElasticWindSim(deck.bodies),
		new TreeMotionSim(tree),
		new PioneerWindSim(pioneers)
	])
		checkSway(sim, sim.motion, 3);
});
