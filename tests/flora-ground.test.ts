/** Headless contracts for free ground, parameter cadences and several Flora roots in one scene. */

import { expect, test } from 'bun:test';
import { type InstancedBufferGeometry, type Mesh, Scene, WebGPURenderer } from 'three/webgpu';
import * as core from '#lib';
import { CityScene, Envelope, Flora, type FloraInputs, floraParameters, Terrain } from '#lib';
import { FloraOverlay } from '#lib/gpu/flora/flora-overlay.ts';
import { FlowOverlay } from '#lib/gpu/flow-overlay.ts';
import { ShadowReceiver } from '#lib/gpu/shadow-receiver.ts';
import { ringContains } from '#lib/sim/flora/contracts/ring-geometry.ts';
import { tier } from './brutalist-audit.ts';
import { changedLayers, tussockRoots } from './flora-audit.ts';

/** Adds Terrain with water and a building, and expects dry roots on the ground around it. */
function checkTerrainMeadow(scene: CityScene, meadow: Flora): void {
	const flatCount = tussockRoots(meadow.plan).length;
	const terrain = new Terrain({
		size: 64,
		relief: 0.6,
		runoff: 0.6,
		sea: 0,
		sinuosity: 1,
		mobility: 1
	});
	const block = tier('16,-12 16,-4 24,-4 24,-12', -50, 60);
	scene.add(terrain, new Envelope({ name: 'block', volume: block }));
	const roots = tussockRoots(meadow.plan);
	expect(roots.length).toBeWithin(1, flatCount);
	expect(meadow.plan.stats.walls).toBe(0);
	for (const [x, y, z] of roots) {
		expect(Math.abs(y - terrain.heightAt(x, z))).toBeLessThan(0.1);
		expect([terrain.waterAt(x, z), ringContains(block.ring, x, z)]).toEqual([null, false]);
	}
	const settled = meadow.plan;
	scene.tick(1);
	expect(meadow.plan).toBe(settled);
}

test('free ground grows without buildings and follows Terrain', () => {
	const ground = { groundX: 20, groundZ: -8, groundWidth: 24, groundDepth: 14 };
	const scene = new CityScene({ seed: 5 }).add(new Flora({ name: 'meadow', ...ground }));
	const meadow = scene.children[0] as Flora;
	const flat = meadow.plan;
	expect([flat.stats.trees > 0, flat.stats.blossoms > 0, flat.stats.hardware]).toEqual([
		true,
		true,
		0
	]);
	expect(Math.abs(flat.hydrology.massBalance.relativeError)).toBeLessThan(1e-6);
	expect(tussockRoots(flat).length).toBeGreaterThan(100);
	for (const [x, y, z] of tussockRoots(flat)) {
		expect(Math.abs(y)).toBeLessThan(0.05);
		expect([Math.abs(x - 20) < 12, Math.abs(z + 8) < 7]).toEqual([true, true]);
	}
	const restored = CityScene.fromJSON(JSON.parse(JSON.stringify(scene.toJSON())));
	const copy = restored.children[0] as Flora;
	expect(copy.toJSON()).toMatchObject(ground);
	expect([copy.plan.structuralKey, copy.plan.deck]).toEqual([flat.structuralKey, flat.deck]);
	checkTerrainMeadow(scene, meadow);
	expect(() => meadow.setValues({ groundWidth: 65 })).toThrow(RangeError);
});

test('Flora greens a grouped house and a placed prototype where they stand', () => {
	const shell = { volume: { width: 12, depth: 8, height: 9 }, roofs: true, facade: 'historic' };
	const pose = { position: [200, 1, -4], rotationY: Math.PI / 2, ground: 'terrain' } as const;
	const house = new Envelope({ ...shell, ...pose, capRole: 'joint' });
	const [terrain, flora] = [new Terrain({ size: 64, relief: 20 }), new Flora()];
	const scene = new CityScene().add(terrain, new core.CityNode().add(house), flora);
	const [x, y, z] = house.worldPosition;
	expect(y).toBe(1 + terrain.heightAt(32, -4));
	const placements = [{ prototype: 'a', position: [x, y, z], rotationY: Math.PI / 2 }] as const;
	scene.add(new core.EnvelopeSet({ placements }).add(new Envelope({ name: 'a', ...shell })));
	const { walls, decks } = flora.plan.surfaces;
	const reach = walls.map(({ origin, w }) => (origin[0] - x) * w[0] + (origin[2] - z) * w[2]);
	expect(reach.map(Math.round).sort()).toEqual([4, 4, 4, 4, 6, 6, 6, 6]);
	expect(decks[0].origin[1] - y).toBeCloseTo(9.06);
});

test('a grouped City is drawn and greened, and only its massing gives way to Buildings', () => {
	const city = new core.City({ massing: { maxFloors: 2 } });
	const group = new core.CityNode().add(city, new core.Buildings(), new Flora());
	const scene = new CityScene().add(new core.Grid({ cellSize: 48 }), new core.Paths(), group);
	const [canvas, overlay] = [{} as HTMLCanvasElement, new FlowOverlay()];
	const renderer = Object.assign(new WebGPURenderer({ canvas }), { render() {} });
	const drawn = () => {
		overlay.sync(renderer, new Scene(), scene);
		return ['units', 'blocks'].map((key) => !!Reflect.get(overlay, key));
	};
	expect(drawn()).toEqual([false, false]);
	expect((group.children[2] as Flora).plan.stats.walls).toBeGreaterThan(3);
	group.remove(city).add(new core.City());
	expect(drawn()).toEqual([false, true]);
});

test('every mesh grammar ends flush at joints', () => {
	const meshed = Object.values(core.grammars).filter((grammar) => 'build' in grammar);
	for (const { presets, resolve, build } of meshed as core.FacadeGrammar[]) {
		const house = new Envelope({ ...resolve(Object.keys(presets)[0]), capRole: 'joint' });
		const { positions } = build(house.setValues({ baseRole: 'joint' })).opaque;
		const gaps = positions.filter((_, i) => i % 3 === 1).map((y) => Math.max(-y, y - 13.6));
		expect(Math.max(...gaps)).toBeWithin(-1e-3, 1e-3);
	}
	expect(() => new Envelope({ capRole: 'flat' as never })).toThrow(RangeError);
});

test('every parameter reports the cadence that its edits really have', () => {
	const shell = new Envelope({ volume: { width: 9, depth: 7, height: 7.2 }, roofs: true });
	const greening = new Flora({ name: 'greening' });
	const meadow = new Flora({ groundX: 20, groundZ: -8, groundWidth: 12, groundDepth: 12 });
	new CityScene({ seed: 5 }).add(shell, greening);
	for (const [key, { cadence }] of Object.entries(floraParameters)) {
		const flora = key.startsWith('ground') ? meadow : greening;
		const before = flora.plan;
		const value = flora[key as keyof FloraInputs];
		const layers = changedLayers(
			before,
			flora.setValues({ [key]: typeof value === 'number' ? value * 0.5 : !value }).plan
		);
		const isLayout = layers.includes('surfaces') || layers.includes('hydrology');
		expect([key, layers.length > 0, isLayout]).toEqual([
			key,
			cadence !== 'uniform',
			cadence === 'layout'
		]);
	}
});

test('two Flora roots are drawn together and release only their own buffers', () => {
	const scene = new CityScene({ seed: 9 });
	const street = new Flora({ name: 'street' });
	const meadow = new Flora({ name: 'meadow', groundX: 30, groundWidth: 14, groundDepth: 14 });
	scene.add(
		new Envelope({ volume: { width: 9, depth: 7, height: 7.2 }, roofs: true }),
		street,
		meadow
	);
	expect([street.plan.stats.walls, meadow.plan.stats.walls]).toEqual([4, 0]);
	const renderer = new WebGPURenderer({ canvas: {} as HTMLCanvasElement });
	const overlay = new FloraOverlay({ shadowReceiver: new ShadowReceiver() });
	const stage = new Scene();
	overlay.sync(renderer, stage, scene);
	overlay.sync(renderer, stage, scene);
	expect(stage.children).toHaveLength(2);
	const released = stage.children.map((group) => {
		const grass = group.getObjectByName('flora-roof-grass') as Mesh;
		expect((grass.geometry as InstancedBufferGeometry).instanceCount).toBeGreaterThan(0);
		const names: string[] = [];
		grass.geometry.addEventListener('dispose', () => names.push(grass.name));
		return names;
	});
	const [, kept] = stage.children;
	scene.remove(street);
	overlay.sync(renderer, stage, scene);
	expect(stage.children).toHaveLength(1);
	expect(stage.children[0]).toBe(kept);
	expect(released.map((names) => names.length)).toEqual([1, 0]);
	overlay.dispose();
	expect([stage.children.length, released[1].length]).toEqual([0, 1]);
});

test('houses past the 64-building planting cap still occlude meadows and keep footprints free', () => {
	const placements = Array.from({ length: 70 }, (_, i) => ({
		prototype: 'box',
		position: [i === 69 ? 0 : (i + 2) * 30, 0, 0] as const
	}));
	const set = new core.EnvelopeSet({ placements }).add(
		new Envelope({ name: 'box', volume: { width: 12, depth: 12, height: 8 } })
	);
	const meadow = new Flora({ groundWidth: 24, groundDepth: 24, trees: 1 });
	const greening = new Flora();
	new CityScene({ seed: 7 }).add(set, meadow, greening);
	expect([greening.plan.stats.buildings, meadow.plan.stats.buildings]).toEqual([64, 0]);
	expect(meadow.plan.surfaces.grounds[0].obstacles).toHaveLength(1);
	const inside = meadow.plan.surfaces.treeSlots.filter(
		({ position: [x, , z] }) => Math.abs(x) < 6 && Math.abs(z) < 6
	);
	expect(inside).toHaveLength(0);
	const mixed = new core.EnvelopeSet({
		params: { warmth: 0.6 },
		placements: [
			{ prototype: 'h', position: [0, 0, 0] },
			{ prototype: 'i', position: [20, 0, 0] }
		]
	}).add(
		new Envelope({ name: 'h', ...core.grammars.historic.resolve('berliner-gruenderzeit') }),
		new Envelope({ name: 'i', ...core.grammars.industrial.resolve('ruhr-foundry') })
	);
	const green = new Flora();
	new CityScene({ seed: 7 }).add(mixed, green);
	expect(green.plan.stats.buildings).toBe(2);
});
