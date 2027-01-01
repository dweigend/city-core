/** Scene contracts that every cache and local update must keep: A3 inputs, A4 edits, A6 seeds. */

import { expect, test } from 'bun:test';
import { PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu';
import { EnvelopeOverlay } from '#lib/gpu/envelope-overlay.ts';
import type { EnvelopeStyle } from '#lib/gpu/envelope-style.ts';
import { FlowOverlay } from '#lib/gpu/flow-overlay.ts';
import { ShadowReceiver } from '#lib/gpu/shadow-receiver.ts';
import * as core from '../src/lib/index.ts';

const { Buildings, City, CityScene, Envelope, EnvelopeSet, Flora, Grid } = core;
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
	const skyways = new Skyways();
	skyways.add(new Skyways({ name: 'gallery', pattern: 'gallery' }));
	scene.add(
		new Terrain({ size: 256, relief, sea: 3.5, runoff: 0.65 }),
		new Grid({ cellSize: 24, adapt: { terrain: 'height', shore: 'clip' } }),
		new Space({ height }),
		new Paths(),
		new City({ blocks, massing: { minFloors: 2, maxFloors: 12, setbacks: true } }),
		skyways,
		new Buildings({ ...grammars.historic.resolve(), styles: [tower] }),
		new Envelope({ name: 'house', volume, ...grammars.historic.resolve('haussmann-boulevard') })
	);
	return scene;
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
	expect(new Flora().toJSON().kind).toBe('Flora');
	expect(Flora.fromJSON({ kind: 'flora', years: 3 }).years).toBe(3);
});

test('an earlier sibling of another kind leaves the city unchanged', () => {
	const crowded = new CityScene({ seed: 42 }).add(new EnvelopeSet(), ...buildScene().children);
	expect(derivedState(crowded)).toEqual(derivedState(buildScene()));
	const grouped = new CityScene().add(new core.CityNode().add(new Grid()), new Space());
	expect(requireNode(grouped, Space).complex.cellKeys).not.toHaveLength(0);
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

test('picked recipes rebuild the plan they describe', () => {
	const { recipes } = grammars;
	const { rules } = recipes.library.get('brick') ?? {};
	const own = { name: 'own-brick', slot: 'construction', tags: ['own'], rules } as const;
	const options = { seed: 7, library: recipes.library.extend([own]), tags: ['timber'] };
	const { picked, palette } = recipes.pick({ construction: 'own' }, options);
	expect(picked.construction).toBe('own-brick');
	expect(recipes.resolve(picked, options)).toEqual(
		recipes.resolve({ construction: 'own' }, options)
	);
	expect(recipes.resolve(picked, options).surfaces).toEqual(palette);
});

test('a lower industrial detail level thins the near view only', () => {
	const house = new Envelope({ volume, ...grammars.industrial.resolve('ruhr-foundry') });
	const triangles = (detailLevel: number, lod: 0 | 2) =>
		grammars.industrial.build(house, { lod, params: { detailLevel } }).stats.triangles;
	const near = [1, 0.7, 0.45, 0.1].map((level) => triangles(level, 0));
	expect(near).toEqual([...new Set(near)].sort((a, b) => b - a));
	expect(triangles(0, 2)).toBe(triangles(1, 2));
});

test('live Envelope style edits report changed shadow casters exactly once', () => {
	const overlay = new EnvelopeOverlay({ shadowReceiver: new ShadowReceiver() });
	const camera = new PerspectiveCamera();
	const scene = new CityScene().add(new Envelope({ volume }));
	overlay.style.palette = { glass: { color: 1 } };
	overlay.sync(new Scene(), scene);
	overlay.track(camera);
	const reports = (edit: Partial<EnvelopeStyle>) => {
		Object.assign(overlay.style, edit);
		return [overlay.track(camera), overlay.track(camera)];
	};
	const palette = { glass: { color: 1, opacity: 0.5 } };
	for (const edit of [{ depth: 0 }, { palette }, { mass: !overlay.style.mass }])
		expect(reports(edit)).toEqual([true, false]);
	expect(reports({ palette: { glass: { color: 2, opacity: 0.5 } } })).toEqual([false, false]);
	overlay.dispose();
});

test('stacked Tube drums keep the distant budget or are rejected', () => {
	const drum = { shape: 'cylinder', radius: 20, height: 6, segments: 64 } as const;
	const { ring } = new Envelope({ volume: drum }).volume.tiers[0];
	const design = grammars.tube.resolve({ ...grammars.tube.presets.pompidou, skin: 0.5 });
	const triangles = (count: number) => {
		const tiers = Array.from({ length: count }, (_, i) => {
			return { ring, bottomY: i * 6, topY: i * 6 + 6 };
		});
		const house = new Envelope({ name: 'house', volume: { tiers }, floorHeight: 3, ...design });
		return grammars.tube.build(house, { lod: 2 }).stats.triangles;
	};
	expect(triangles(7)).toBeLessThanOrEqual(2_000);
	expect(() => triangles(8)).toThrow(RangeError);
});

test('mesh grammars reject storey grids without a bounded, advancing step', () => {
	for (const grid of [{ floorHeight: 1e-7 }, { datum: 1e20 }, { datum: -1e20 }]) {
		const house = new Envelope({ volume, ...grammars.tube.resolve(), ...grid });
		expect(() => grammars.tube.build(house, { lod: 2 })).toThrow(RangeError);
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

test('City solids give way to Buildings and draw no placeholders without a unit', () => {
	const scene = buildScene();
	const [city, buildings] = [requireNode(scene, City), requireNode(scene, Buildings)];
	const facades = city.snapshot.units.map(({ floors }) => (floors >= 8 ? 'eco' : 'historic'));
	expect(buildings.envelopes.map(({ facade }) => facade)).toEqual(facades);
	expect(() => buildings.setValues({ styles: [{ ...tower, facade: 'tube' }] })).toThrow(RangeError);
	const houses = new EnvelopeOverlay({ shadowReceiver: new ShadowReceiver() });
	const [overlay, stage] = [new FlowOverlay(), new Scene()];
	const renderer = new WebGPURenderer({ canvas: {} as HTMLCanvasElement });
	const drawn = () => {
		houses.sync(stage, scene);
		overlay.sync(Object.assign(renderer, { render() {} }), new Scene(), scene);
		const solids = ['units', 'ports', 'blocks'].map((key) => !!Reflect.get(overlay, key));
		return [stage.children.length, ...solids];
	};
	expect(drawn()).toEqual([facades.length + 1, false, true, false]);
	scene.remove(buildings);
	expect(drawn()).toEqual([1, true, true, false]);
	city.setValues({ blocks: Object.fromEntries(city.snapshot.blocks.map((b) => [b.key, 'plaza'])) });
	expect([city.snapshot.units.length, drawn()[3]]).toEqual([0, false]);
});

test('rerolled child districts restore identical Grid meshes from JSON', () => {
	const child = new Grid({ name: 'v', pattern: 'voronoi', cellSize: 20 });
	const scene = new CityScene({ seed: 7 }).add(new Grid({ name: 'root' }).add(child));
	child.reroll().reroll();
	const restored = CityScene.fromJSON(JSON.parse(JSON.stringify(scene)));
	expect(requireNode(restored, Grid).mesh.vertexX).toEqual(requireNode(scene, Grid).mesh.vertexX);
});
