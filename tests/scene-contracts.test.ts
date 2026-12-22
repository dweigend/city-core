/** Scene contracts that every cache and local update must keep: A3 inputs, A4 edits, A6 seeds. */

import { expect, test } from 'bun:test';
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
