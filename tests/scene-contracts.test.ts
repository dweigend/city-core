/** Headless scene contracts: A3 inputs, A4 reactive edits, A6 seeds, and A7 roundtrips. */

import { expect, test } from 'bun:test';
import * as THREE from 'three/webgpu';
import { ShadowReceiver } from '#lib/gpu/shadow-receiver.ts';
import { StageAtmosphere } from '#lib/gpu/stage-atmosphere.ts';
import { SunShadowWindow } from '#lib/gpu/sun-shadow-window.ts';
import * as core from '../src/lib/index.ts';

const { Buildings, City, CityNode, CityScene, Envelope, EnvelopeSet, Grid } = core;
const { grammars, Paths, Skyways, Space, Terrain } = core;
type CityScene = core.CityScene;
const volume = { width: 12, height: 14, depth: 12 };
const tower = { match: { minFloors: 8 }, ...grammars.eco.resolve() };

interface SceneInputs {
	readonly relief?: number;
	readonly height?: number;
	readonly blocks?: core.BlockOverrides;
}

function buildScene({ relief = 28, height = 30, blocks = {} }: SceneInputs = {}): CityScene {
	const scene = new CityScene({ seed: 42 });
	const skyways = new Skyways().add(new Skyways({ name: 'gallery', pattern: 'gallery' }));
	return scene.add(
		new Terrain({ size: 256, relief, sea: 3.5, runoff: 0.65 }),
		new Grid({ cellSize: 24, adapt: { terrain: 'height', shore: 'clip' } }),
		new Space({ height }),
		new Paths(),
		new City({ blocks, massing: { minFloors: 2, maxFloors: 12, setbacks: true } }),
		skyways,
		new Buildings({ ...grammars.historic.resolve(), styles: [tower] }),
		new Envelope({ name: 'house', volume, ...grammars.historic.resolve('haussmann-boulevard') })
	);
}

function requireNode<Node>(scene: CityScene, type: new (...options: never[]) => Node): Node {
	const node = scene.children.find((child) => child instanceof type);
	if (!node) throw new Error(`Missing ${type.name}`);
	return node as Node;
}

/** Everything a renderer reads, without the counters that only mark a change. */
function derivedState(scene: CityScene) {
	const { layers, reports, ports } = requireNode(scene, Skyways).plan;
	return structuredClone({
		mesh: requireNode(scene, Grid).mesh,
		space: requireNode(scene, Space).complex,
		units: requireNode(scene, City).snapshot.units,
		widths: requireNode(scene, Paths).plan.widths,
		skyways: { layers, reports, ports },
		buildings: requireNode(scene, Buildings).envelopes.map((unit) => [unit.seed, unit.toJSON()]),
		facade: grammars.historic.build(requireNode(scene, Envelope), { lod: 1 })
	});
}

test('a scene restored from JSON derives the same city', () => {
	const scene = buildScene();
	const restored = CityScene.fromJSON(JSON.parse(JSON.stringify(scene)));
	expect(restored.toJSON()).toEqual(scene.toJSON());
	expect(derivedState(restored)).toEqual(derivedState(scene));

	const terrain = new Terrain({ seed: 1 });
	new CityScene({ seed: 42 }).add(terrain);
	expect([terrain.seed, terrain.toJSON().seed]).toEqual([1, 1]);
});

test('siblings of another kind and rerolled child grids preserve deterministic seeds', () => {
	const crowded = new CityScene({ seed: 42 }).add(new EnvelopeSet(), ...buildScene().children);
	expect(derivedState(crowded)).toEqual(derivedState(buildScene()));

	const grouped = new CityScene().add(new CityNode().add(new Grid()), new Space());
	expect(requireNode(grouped, Space).complex.cellKeys).not.toHaveLength(0);

	const child = new Grid({ name: 'v', pattern: 'voronoi', cellSize: 20 });
	const districts = new CityScene({ seed: 7 }).add(new Grid({ name: 'root' }).add(child));
	child.reroll().reroll();
	const restored = CityScene.fromJSON(JSON.parse(JSON.stringify(districts)));
	expect(requireNode(restored, Grid).mesh.vertexX).toEqual(
		requireNode(districts, Grid).mesh.vertexX
	);
});

test('an edited scene derives the same city as a fresh one', () => {
	const scene = buildScene();
	derivedState(scene);
	requireNode(scene, Terrain).setValues({ relief: 40 });
	expect(derivedState(scene)).toEqual(derivedState(buildScene({ relief: 40 })));

	const [{ key }] = requireNode(scene, City).snapshot.blocks.filter(({ role }) => role === 'built');
	const blocks = { [key]: 'plaza' } as const;
	requireNode(scene, City).setValues({ blocks });
	expect(derivedState(scene)).toEqual(derivedState(buildScene({ relief: 40, blocks })));

	requireNode(scene, Space).setValues({ height: 20 });
	expect(derivedState(scene)).toEqual(derivedState(buildScene({ relief: 40, blocks, height: 20 })));
});

test('an Envelope that switches grammars equals a fresh one', () => {
	const plans = Object.values(grammars).map((grammar) => grammar.resolve());
	const house = new Envelope({ volume });
	for (const plan of [...plans, ...plans.slice().reverse()]) {
		const inputs = { floorHeight: 3, ...plan };
		const fresh = new Envelope({ volume, ...inputs });
		house.setValues(inputs);
		expect([house.floorHeight, house.toJSON()]).toEqual([3, fresh.toJSON()]);
		expect(house.scopes).toEqual(fresh.scopes);
	}
});

test('listeners at every level see a new scene revision and fresh ancestors', () => {
	expect.assertions(4);
	const scene = buildScene();
	const zone = new Space({ name: 'zone', height: 9 });
	const space = requireNode(scene, Space).add(zone);
	let seen = { revision: scene.revision, complex: space.complex };
	zone.addEventListener('change', () => {
		expect(scene.revision).toBeGreaterThan(seen.revision);
		expect(space.complex).not.toBe(seen.complex);
		seen = { revision: scene.revision, complex: space.complex };
	});
	zone.setValues({ height: 12 }).reroll();
});

test('Skyways layers keep overrides and check spans against their root', () => {
	const layer = new Skyways({ name: 'low', maxSpan: 5 });
	expect(() => new Skyways().add(layer)).toThrow(RangeError);
	const root = new Skyways({ minSpan: 2 }).add(layer);
	layer.add(new Skyways({ maxSpan: 4 }));
	layer.setValues({ width: root.width });
	expect(Skyways.fromJSON(root.toJSON()).toJSON()).toEqual(root.toJSON());
	expect(() => root.setValues({ minSpan: 6, width: 3 })).toThrow(RangeError);
	expect([root.minSpan, root.width]).toEqual([2, 2.4]);
	expect([root.setValues({ width: 4 }).width, layer.width]).toEqual([4, 2.4]);
});

test('Buildings match City units by style and reject invalid rules atomically', () => {
	const scene = buildScene();
	const [city, buildings] = [requireNode(scene, City), requireNode(scene, Buildings)];
	const facades = city.snapshot.units.map(({ floors }) => (floors >= 8 ? 'eco' : 'historic'));
	expect(buildings.envelopes.map(({ facade }) => facade)).toEqual(facades);
	expect(() => buildings.setValues({ styles: [{ ...tower, facade: 'tube' }] })).toThrow(RangeError);

	const badRule = { Wall: { split: 'y', parts: [['A', { param: 'nope' }]] } } as const;
	const fresh = new Buildings();
	expect(() => fresh.setValues({ rules: badRule })).toThrow(RangeError);
	expect(() => new Buildings({ ...grammars.historic.resolve(), rules: badRule })).toThrow(
		RangeError
	);
	expect(fresh.toJSON()).toEqual({ kind: 'Buildings' });
});

test('StageAtmosphere merges live patches and rejects invalid ones atomically', () => {
	const [stage, sun] = [new THREE.Scene(), new THREE.DirectionalLight()];
	const output = { toneMappingExposure: 0 };
	const shadows = new SunShadowWindow(sun, new ShadowReceiver());
	const live = new StageAtmosphere(stage, output, shadows, { fog: { near: 10, far: 20 } });
	const { fog } = stage;
	const state = () => {
		const aim = sun.position.toArray().map((value) => Number(value.toFixed(3)));
		return JSON.parse(JSON.stringify([stage.background, stage.fog, output, sun.intensity, aim]));
	};
	live.set({ background: 0x102030, exposure: 2, sun: { position: [0, 3, 4], intensity: 3 } });
	live.setSun({ azimuth: Math.PI / 2, distance: 10 }); // Turns the position into angles.
	const [merged, haze] = [state(), { color: 0x102030, near: 10, far: 20 }];
	expect(merged).toMatchObject([0x102030, haze, { toneMappingExposure: 2 }, 3, [8, 6, 0]]);
	const suns = [{ position: [0, 0, 0] }, { distance: 0 }, { intensity: -1 }] as const;
	const looks = [{ fog: { near: 9, far: 3 } }, { background: -1 }, { toneMapping: 'none' }];
	const patches = [...looks, { exposure: 0 }, ...suns.map((patch) => ({ sun: patch }))];
	for (const patch of patches)
		expect(() => live.set({ exposure: 1, sun: { intensity: 9 }, ...patch })).toThrow(RangeError);
	for (const patch of suns) expect(() => live.setSun({ targetY: 0, ...patch })).toThrow(RangeError);
	live.set({ sun: {} }); // Applies every stored input again.
	expect([state(), stage.fog === fog]).toEqual([merged, true]);
});
