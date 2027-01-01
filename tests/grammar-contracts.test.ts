/** Rules that all seven grammars share: presets, cadence, variation, blending, building, saving. */

import { expect, test } from 'bun:test';
import { CityScene, Envelope, grammars } from '../src/lib/index.ts';
import type {
	CoordinateGrammar,
	FacadeGrammar,
	GrammarPlan
} from '../src/lib/sim/grammars/index.ts';

type Design = Record<string, string | number | boolean>;

const volume = { width: 16, depth: 12, height: 12 };
const { recipes, spectrum, ...meshed } = grammars;
const meshGrammars = Object.values(meshed) as unknown as FacadeGrammar<Design>[];
const continuous = [spectrum, ...meshGrammars] as unknown as CoordinateGrammar<
	Design,
	string,
	GrammarPlan
>[];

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
