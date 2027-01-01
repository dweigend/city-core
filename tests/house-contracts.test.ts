/** Contracts of houses: standalone, as bare volumes in an `EnvelopeSet`, in City and in all grammars. */

import { expect, test } from 'bun:test';
import { InstancedMesh, PerspectiveCamera, Scene } from 'three/webgpu';
import * as core from '#lib';
import { EnvelopeOverlay } from '#lib/gpu/envelope-overlay.ts';
import { ShadowReceiver } from '#lib/gpu/shadow-receiver.ts';
import { divideStoreys } from '#lib/sim/grammars/facade/storey-bays.ts';
import type { CoordinateGrammar, FacadeGrammar, GrammarPlan } from '#lib/sim/grammars/index.ts';

const { CityScene, Envelope, EnvelopeSet, Flora, Grid, grammars, steppedVolume } = core;
/** A rectangle around the origin in the winding that `steppedVolume` has to turn. */
const footprint = [-9, 9].flatMap((x) => [-7, 7].map((z) => [x, x < 0 ? z : -z] as const));
const pose = { position: [8, 1, -4], rotationY: 0.5, ground: 'terrain' } as const;
const surfaces = { wall: { color: 0xb5543c }, roof: { color: 0x404040 } } as const;

type Design = Record<string, string | number | boolean>;
type Continuous = CoordinateGrammar<Design, string, GrammarPlan>;

const volume = { width: 16, depth: 12, height: 12 };
const { recipes, spectrum, ...meshed } = grammars;
const meshGrammars = Object.values(meshed) as unknown as FacadeGrammar<Design>[];
const continuous = [spectrum, ...meshGrammars] as unknown as Continuous[];

test('a stepped house with surfaces and Flora needs no City, Grid or Terrain', () => {
	const volume = steppedVolume({ footprint, floors: 10, floorHeight: 3, bottomY: 2 });
	expect(volume.tiers.map(({ bottomY, topY }) => [bottomY, topY])).toEqual([
		[2, 11],
		[11, 20],
		[20, 32]
	]);
	const reach = volume.tiers.map(({ ring }) => Math.max(...ring.map(([x]) => x)));
	expect(reach[0] > reach[1] && reach[1] > reach[2]).toBe(true);
	const options = { volume, floorHeight: 3, datum: 2, roofs: true, ...pose };
	const house = new Envelope({ name: 'house', ...options, surfaces });
	const scene = new CityScene({ seed: 7 }).add(house, new Flora({ name: 'green' }));
	const restored = CityScene.fromJSON(JSON.parse(JSON.stringify(scene)));
	expect(restored.toJSON()).toEqual(scene.toJSON());
	const [copy, green] = restored.children as [core.Envelope, core.Flora];
	expect(copy.toJSON()).toMatchObject({ ...options, surfaces });
	expect(green.plan.stats.walls).toBeGreaterThanOrEqual(4);
	expect(green.plan.stats.climbers).toBeGreaterThan(0);
	expect(green.plan.stats).toEqual((scene.children[1] as core.Flora).plan.stats);

	const corner = [...footprint.slice(0, 3), [-4, 4] as const];
	const invalid = [{ floors: 0 }, { footprint: corner }, { storeys: 3 }, { floorHeight: NaN }];
	for (const patch of [...invalid, { floorHeight: null as never }])
		expect(() => steppedVolume({ footprint, floors: 6, ...patch })).toThrow(RangeError);
	const tall = { bottomY: 0, topY: 2000, floorHeight: 1 };
	expect(divideStoreys({ ...tall, datum: 0 })).toHaveLength(2000);
	expect(() => divideStoreys({ ...tall, datum: 0.5 })).toThrow(RangeError);
});

test('an EnvelopeSet on a Grid draws each bare volume once and releases it', () => {
	const grid = new Grid({ cellSize: 30 });
	const placements = alternatingPlacements(grid);
	const stepped = new Envelope({
		name: 'stepped',
		volume: steppedVolume({ footprint, floors: 8 })
	});
	const box = new Envelope({ name: 'box', volume: { width: 9, height: 6, depth: 9 }, surfaces });
	const set = new EnvelopeSet({ placements }).add(stepped, box);
	const scene = new CityScene({ seed: 42 }).add(grid, set);
	const overlay = new EnvelopeOverlay({ shadowReceiver: new ShadowReceiver() });
	const stage = new Scene();
	// The camera sees all three distance tiers, which share the draw of a bare volume.
	const camera = new PerspectiveCamera(120, 1, 0.1, 1000);
	camera.position.set(0, 120, 0);
	camera.lookAt(0, 0, 0);
	const draws = () => {
		overlay.sync(stage, scene);
		overlay.track(camera);
		const meshes: InstancedMesh[] = [];
		stage.traverseVisible((node) => {
			if (node instanceof InstancedMesh && node.layers.isEnabled(0)) meshes.push(node);
		});
		return meshes;
	};
	const before = draws();
	expect(before.map(({ count }) => count)).toEqual([6, 6]);
	camera.lookAt(0, 500, 1); // Turning away culls draws but keeps every caster.
	expect([overlay.track(camera), before[0].visible]).toEqual([false, false]);
	camera.lookAt(0, 0, 0);
	let released = 0;
	for (const { geometry, material } of before)
		for (const owned of [geometry, material].flat())
			owned.addEventListener('dispose', () => released++);
	box.setValues({ surfaces: {} });
	expect(draws().every((mesh, i) => mesh === before[i])).toBe(true);
	box.setValues({ rules: { Wall: { part: 'panel' } } });
	expect(draws).toThrow(RangeError);
	overlay.dispose();
	expect([released, stage.children.length]).toEqual([4, 0]);
});

test('a placed Envelope follows the Terrain without new geometry', () => {
	const scene = new CityScene().add(new Envelope({ volume, ...pose, facade: 'historic' }));
	const terrain = new core.Terrain({ size: 64, relief: 20 });
	const overlay = new EnvelopeOverlay({ shadowReceiver: new ShadowReceiver() });
	const stage = new Scene();
	overlay.sync(stage, scene);
	const [group] = stage.children;
	const { position } = (group.children[0] as InstancedMesh).geometry.attributes;
	const { version } = position;
	scene.add(terrain);
	expect([overlay.sync(stage, scene), overlay.sync(stage, scene)]).toEqual([true, false]);
	const placed = [...group.position, group.rotation.y, position.version];
	expect(placed).toEqual([8, 1 + terrain.heightAt(8, -4), -4, 0.5, version]);
});

test('City keeps the buildings and ports of the W0 baseline', () => {
	const city = new core.City({
		massing: { floorHeight: 4, minFloors: 2, maxFloors: 10, setbacks: true }
	});
	const region = [-96, 96].flatMap((x) => [-80, 80].map((z) => [x, x < 0 ? -z : z] as const));
	new CityScene({ seed: 42 }).add(
		new core.Terrain({ size: 256, spacing: 4, relief: 24, sea: 3.5, runoff: 0.65 }),
		new Grid({ cellSize: 24, region, adapt: { terrain: 'height', shore: 'clip' } }),
		new core.Paths(),
		city
	);
	const { blocks, units, ports } = city.snapshot;
	expect([blocks.length, units.length, ports.length]).toEqual([26, 25, 468]);
	const keys = units.slice(0, 10).map(({ key, tiers }) => `${key}:${tiers.length}`);
	const tiers = '0/-3:2 1/-3:1 2/-3:2 3/-3:1 -4/-2:1 1/-2:1 2/-2:1 3/-2:1 -4/-1:1 1/-1:1'.split(
		' '
	);
	expect(keys).toEqual(tiers.map((unit) => `city:square/${unit.replace(':', '/0#0:')}`));
});

test('every grammar describes, validates and saves its presets', () => {
	for (const grammar of Object.values(grammars)) {
		const names = Object.keys(grammar.parameters).sort();
		for (const { cadence } of Object.values(grammar.parameters))
			expect(['layout', 'geometry', 'uniform']).toContain(cadence);
		for (const [name, preset] of Object.entries(grammar.presets)) {
			expect(Object.keys(preset).sort()).toEqual(names);
			grammar.validate(preset);
			const scene = new CityScene({ seed: 7 });
			scene.add(new Envelope({ name: 'house', volume, ...grammar.resolve(name as never) }));
			const restored = CityScene.fromJSON(JSON.parse(JSON.stringify(scene)));
			expect(restored.toJSON()).toEqual(scene.toJSON());
		}
		expect(() => grammar.validate({ unknown: 1 })).toThrow(RangeError);
	}
});

test('seeds and blends give valid, repeatable designs', () => {
	for (const { name, parameters, presets, validate, sample, lerp } of continuous) {
		const designs = Array.from({ length: 12 }, (_, seed) => sample(seed));
		expect(designs.map((_, seed) => sample(seed))).toEqual(designs);
		expect(new Set(designs.map((design) => JSON.stringify(design))).size).toBeGreaterThan(9);
		for (const seed of [-1, 0.5, 'random' as never]) expect(() => sample(seed)).toThrow(RangeError);

		const [a, b] = Object.values(presets);
		expect([-1, 0, 1, 2].map((t) => lerp(a, b, t))).toEqual([a, a, b, b]);
		const [before, after] = [0.49, 0.51].map((t) => lerp(a, b, t));
		const menus = Object.keys(parameters).filter((key) => parameters[key].type !== 'number');
		for (const key of menus)
			expect([name, before[key], after[key]]).toEqual([name, a[key], b[key]]);
		for (const design of [...designs, before, after]) validate(design);
		expect(() => lerp(a, b, NaN)).toThrow(RangeError);
	}
	const auto = [1, 2, 3, 4, 5, 6].map((seed) => recipes.pick({}, { seed }).picked);
	expect([1, 2, 3, 4, 5, 6].map((seed) => recipes.pick({}, { seed }).picked)).toEqual(auto);
	expect(new Set(auto.map((picked) => JSON.stringify(picked))).size).toBeGreaterThan(1);
});

test('mesh grammars build and key a patch merged over the Envelope params', () => {
	for (const { name, parameters, presets, resolve, build, geometryKey } of meshGrammars) {
		const [, preset] = Object.values(presets);
		const patch = { ['bayWidth' in preset ? 'bayWidth' : 'bay']: 4.4 };
		const house = (design: Design) => new Envelope({ name, volume, ...resolve(design) });
		const merged = { ...preset, ...patch };
		expect(build(house(preset), { lod: 1, params: patch })).toEqual(
			build(house(merged), { lod: 1 })
		);
		expect(() => build(house(preset), { params: { unknown: 1 } })).toThrow(RangeError);

		const live = Object.keys(parameters).filter((key) => parameters[key].cadence === 'uniform');
		const other = Object.values(presets)[2];
		const repainted = Object.fromEntries(live.map((key) => [key, other[key]]));
		expect(geometryKey({ ...preset, ...repainted }, 0)).toBe(geometryKey(preset, 0));
		expect(geometryKey(merged, 0)).not.toBe(geometryKey(preset, 0));
	}
});

test('an Envelope rejects facades and params that no grammar accepts, and ignores equal edits', () => {
	const house = new Envelope({ volume, ...grammars.historic.resolve() });
	const saved = house.toJSON();
	let changes = 0;
	house.addEventListener('change', () => changes++);
	const { bayWidth, ...rest } = house.params;
	house.setValues({}).setValues({ volume: { ...volume }, params: { ...rest, bayWidth } });
	house.setParams({ bayWidth });
	for (const params of [{ bay: 4 }, { arch: 2 }, { arch: 'round' }, null as never]) {
		expect(() => new Envelope({ facade: 'historic', params })).toThrow(RangeError);
		expect(() => Envelope.fromJSON({ ...saved, params })).toThrow(RangeError);
		expect(() => house.setValues({ params })).toThrow(RangeError);
		expect(() => house.setParams(params)).toThrow(RangeError);
	}
	for (const facade of ['gothic', 'spectrum', 'eco'])
		expect(() => house.setValues({ facade })).toThrow(RangeError);
	expect(() => house.setValues({ position: [0, NaN, 0] })).toThrow(RangeError);
	expect([changes, house.toJSON()]).toEqual([0, saved]);
	house.setParams({ arch: 0.9 });
	expect([changes, house.params]).toEqual([1, { ...rest, bayWidth, arch: 0.9 }]);
	const free = new Envelope({ params: { anything: 1 } });
	free.setParams({ more: true });
	expect(free.params).toEqual({ anything: 1, more: true });
});

/** Twelve cells of the Grid, alternating between the two bare prototypes. */
function alternatingPlacements(grid: core.Grid): core.EnvelopePlacement[] {
	return grid.mesh.cellKeys.slice(0, 12).map((key, i) => {
		const { x, y, z } = grid.point(key, 0.5, 0.5);
		return { prototype: i % 2 ? 'stepped' : 'box', position: [x, y, z] };
	});
}
