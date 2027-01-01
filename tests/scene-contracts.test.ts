/** Scene contracts that every cache and local update must keep: A3 inputs, A4 edits, A6 seeds. */

import { expect, test } from 'bun:test';
import { Color, Mesh, type Object3D, PerspectiveCamera, Scene } from 'three/webgpu';
import { EnvelopeOverlay } from '#lib/gpu/envelope-overlay.ts';
import type { EnvelopeStyle } from '#lib/gpu/envelope-style.ts';
import { ShadowReceiver } from '#lib/gpu/shadow-receiver.ts';
import {
	type BlockOverrides,
	City,
	CityScene,
	Envelope,
	EnvelopeSet,
	Grid,
	grammars,
	Paths,
	Skyways,
	Space,
	Terrain
} from '../src/lib/index.ts';

const volume = { width: 12, height: 14, depth: 12 };

interface SceneInputs {
	readonly relief?: number;
	readonly height?: number;
	readonly blocks?: BlockOverrides;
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
		facade: grammars.historic.build(requireNode(scene, Envelope), { lod: 1 })
	});
}

test('a scene restored from JSON derives the same city', () => {
	const scene = buildScene();
	const restored = CityScene.fromJSON(JSON.parse(JSON.stringify(scene)));
	expect(restored.toJSON()).toEqual(scene.toJSON());
	expect(derivedState(restored)).toEqual(derivedState(scene));
});

test('an earlier sibling of another kind leaves the city unchanged', () => {
	const crowded = new CityScene({ seed: 42 });
	crowded.add(new EnvelopeSet(), ...buildScene().children);
	expect(derivedState(crowded)).toEqual(derivedState(buildScene()));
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
		expect(house.toJSON()).toEqual(fresh.toJSON());
		expect(house.scopes).toEqual(fresh.scopes);
	}
});

test('picked recipes rebuild the plan they describe', () => {
	const { recipes } = grammars;
	const { rules } = recipes.library.get('brick') ?? {};
	const own = { name: 'own-brick', slot: 'construction', tags: ['own'], rules } as const;
	const options = { seed: 7, library: recipes.library.extend([own]), tags: ['timber'] };
	const { picked } = recipes.pick({ construction: 'own' }, options);
	expect(picked.construction).toBe('own-brick');
	expect(recipes.resolve(picked, options)).toEqual(
		recipes.resolve({ construction: 'own' }, options)
	);
});

test('a lower industrial detail level thins the near view only', () => {
	const house = new Envelope({ volume, ...grammars.industrial.resolve('ruhr-foundry') });
	const triangles = (detailLevel: number, lod: 0 | 2) =>
		grammars.industrial.build(house, { lod, params: { ...house.params, detailLevel } }).stats
			.triangles;
	const near = [1, 0.7, 0.45, 0.1].map((level) => triangles(level, 0));
	expect(near).toEqual([...new Set(near)].sort((a, b) => b - a));
	expect(triangles(0, 2)).toBe(triangles(1, 2));
});

test('live Envelope style edits report changed shadow casters exactly once', () => {
	const overlay = new EnvelopeOverlay({ shadowReceiver: new ShadowReceiver() });
	const camera = new PerspectiveCamera();
	const scene = new CityScene();
	scene.add(new Envelope({ volume }));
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

test('surfaces stay with their Envelope through JSON and live edits', () => {
	const scene = new CityScene({ seed: 42 });
	const clay = { Wall: { color: 0xb5543c, pattern: 'brick' }, Roof: { color: 0x404040 } } as const;
	const first = new Envelope({ name: 'first', volume, surfaces: clay });
	const second = new Envelope({ name: 'second', volume, surfaces: { Wall: { color: 0x336699 } } });
	const plain = new Envelope({ name: 'plain', volume });
	scene.add(first, second, plain);
	expect(plain.toJSON()).not.toHaveProperty('surfaces');
	expect(first.toJSON().surfaces).toEqual(clay);
	expect(CityScene.fromJSON(JSON.parse(JSON.stringify(scene))).toJSON()).toEqual(scene.toJSON());

	const overlay = new EnvelopeOverlay({ shadowReceiver: new ShadowReceiver() });
	const stage = new Scene();
	overlay.sync(stage, scene);
	const walls = () => stage.children.map(wallPanel);
	const before = walls();
	expect(before.map(({ color }) => color)).toEqual([0xb5543c, 0x336699, null]);

	first.setValues({ surfaces: { ...clay, Wall: { color: 0x88aa44 } } });
	overlay.sync(stage, scene);
	expect(overlay.track(new PerspectiveCamera())).toBe(true); // First frame reports the casters.
	expect(walls().map(({ color }) => color)).toEqual([0x88aa44, 0x336699, null]);
	expect(walls().map(({ geometry }) => geometry)).toEqual(before.map(({ geometry }) => geometry));

	first.setValues({ surfaces: {} });
	overlay.sync(stage, scene);
	expect(walls().map(({ color }) => color)).toEqual([null, 0x336699, null]);
	overlay.dispose();
});

test('invalid surfaces leave an Envelope unchanged', () => {
	const house = new Envelope({ volume, surfaces: { Wall: { color: 1 } } });
	const saved = house.toJSON();
	for (const Wall of [{ color: -1 }, { color: 1, opacity: 2 }, { color: 1, gloss: 1 }])
		expect(() => house.setValues({ surfaces: { Wall } })).toThrow(RangeError);
	expect(house.toJSON()).toEqual(saved);
});

/** Geometry id of an Envelope's wall panels and the finish color its shader reads, if any. */
function wallPanel(draw: Object3D) {
	let panel: { geometry: string; color: number | null } | undefined;
	draw.traverse((object) => {
		if (!(object instanceof Mesh) || !object.geometry.hasAttribute('panelStyle')) return;
		const slot = object.geometry.getAttribute('panelStyle').getX(0);
		let color: number | null = null;
		object.material.colorNode.traverse((node: { array?: unknown[] }) => {
			const entry = node.array?.[slot];
			if (slot > 0 && entry instanceof Color) color = entry.getHex();
		});
		panel = { geometry: object.geometry.uuid, color };
	});
	if (!panel) throw new Error('Missing wall panels');
	return panel;
}
