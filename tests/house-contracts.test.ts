/** Headless contracts for volumes, Envelopes, surfaces, and all facade grammars. */

import { expect, test } from 'bun:test';
import * as core from '#lib';
import { analyticBox } from '#lib/sim/grammars/brutalist/core/analytic-spec.ts';
import { divideStoreys } from '#lib/sim/grammars/facade/storey-bays.ts';
import type { CoordinateGrammar, FacadeGrammar, GrammarPlan } from '#lib/sim/grammars/index.ts';

const { CityScene, Envelope, Flora, grammars, MaterialRole, steppedVolume } = core;
type Design = Record<string, string | number | boolean>;
type Continuous = CoordinateGrammar<Design, string, GrammarPlan>;

const footprint = [-9, 9].flatMap((x) => [-7, 7].map((z) => [x, x < 0 ? z : -z] as const));
const pose = { position: [8, 1, -4], rotationY: 0.5, ground: 'terrain' } as const;
const surfaces = { wall: { color: 0xb5543c }, roof: { color: 0x404040 } } as const;
const volume = { width: 16, depth: 12, height: 12 };
const partyRing: readonly core.Vec2[] = [
	[-5, 5],
	[5, 5],
	[5, -5],
	[-5, -5]
];
const partyVolume = {
	ring: partyRing,
	bottomY: 0,
	topY: 13.6,
	edgeRoles: ['street', 'party', 'side', 'party'] as const
};
const { recipes, spectrum, ...meshed } = grammars;
const meshGrammars = Object.values(meshed) as unknown as FacadeGrammar<Design>[];
const continuous = [spectrum, ...meshGrammars] as unknown as Continuous[];

function badVertices({ positions, normals, uvs, matMeta, vertexCount }: core.FacadeMeshBuffers) {
	let bad = [positions, uvs, matMeta].filter((buf) => !buf.every(Number.isFinite)).length;
	for (let i = 0; i < vertexCount; i++) {
		const [x, y, z] = normals.subarray(i * 3, i * 3 + 3);
		const role = matMeta[i * 4];
		const known = Number.isInteger(role) && role >= 0 && role <= MaterialRole.distant;
		if (!known || !(Math.abs(Math.hypot(x, y, z) - 1) < 1e-3)) bad++;
	}
	return bad;
}

function edgeOverhang(positions: Float32Array, [x, z]: core.Vec2, [ex, ez]: core.Vec2): number {
	const [dx, dz] = [ex - x, ez - z];
	let area = Number.NEGATIVE_INFINITY;
	for (let i = 0; i < positions.length; i += 3)
		area = Math.max(area, (positions[i + 2] - z) * dx - (positions[i] - x) * dz);
	return area / Math.hypot(dx, dz);
}

function partyOverhang({ opaque, glass }: core.FacadeMesh): number {
	const edges: readonly [core.Vec2, core.Vec2][] = [
		[partyRing[1], partyRing[2]],
		[partyRing[3], partyRing[0]]
	];
	return Math.max(
		...edges.flatMap(([a, b]) => [opaque, glass].map((s) => edgeOverhang(s.positions, a, b)))
	);
}

test('steppedVolume, standalone Envelope with Flora, and storey grid bounds hold', () => {
	const stepped = steppedVolume({ footprint, floors: 10, floorHeight: 3, bottomY: 2 });
	expect(stepped.tiers.map(({ bottomY, topY }) => [bottomY, topY])).toEqual([
		[2, 11],
		[11, 20],
		[20, 32]
	]);
	const reach = stepped.tiers.map(({ ring }) => Math.max(...ring.map(([x]) => x)));
	expect(reach[0] > reach[1] && reach[1] > reach[2]).toBe(true);
	const options = { volume: stepped, floorHeight: 3, datum: 2, roofs: true, ...pose };
	const scene = new CityScene({ seed: 7 }).add(
		new Envelope({ name: 'house', ...options, surfaces }),
		new Flora({ name: 'green' })
	);
	const restored = CityScene.fromJSON(JSON.parse(JSON.stringify(scene)));
	expect(restored.toJSON()).toEqual(scene.toJSON());
	expect((restored.children[1] as core.Flora).plan.stats).toEqual(
		(scene.children[1] as core.Flora).plan.stats
	);
	for (const patch of [{ floors: 0 }, { storeys: 3 }, { floorHeight: Number.NaN }])
		expect(() => steppedVolume({ footprint, floors: 6, ...patch })).toThrow(RangeError);
	expect(divideStoreys({ bottomY: 0, topY: 2000, floorHeight: 1, datum: 0 })).toHaveLength(2000);
	expect(() => divideStoreys({ bottomY: 0, topY: 2000, floorHeight: 1, datum: 0.5 })).toThrow(
		RangeError
	);
	for (const grid of [{ floorHeight: 1e-7 }, { datum: 1e20 }, { datum: -1e20 }])
		expect(() =>
			grammars.tube.build(new Envelope({ volume, ...grammars.tube.resolve(), ...grid }), { lod: 2 })
		).toThrow(RangeError);
});

test('all grammars validate, roundtrip, sample, and blend deterministically', () => {
	for (const grammar of Object.values(grammars)) {
		const [name] = Object.keys(grammar.presets);
		const scene = new CityScene({ seed: 7 }).add(
			new Envelope({ name: 'house', volume, ...grammar.resolve(name as never) })
		);
		expect(CityScene.fromJSON(JSON.parse(JSON.stringify(scene))).toJSON()).toEqual(scene.toJSON());
		expect(() => grammar.validate({ unknown: 1 })).toThrow(RangeError);
	}
	for (const { parameters, presets, validate, sample, lerp } of continuous) {
		const designs = Array.from({ length: 8 }, (_, seed) => sample(seed));
		expect(designs.map((_, seed) => sample(seed))).toEqual(designs);
		expect(new Set(designs.map((d) => JSON.stringify(d))).size).toBeGreaterThan(5);
		for (const seed of [-1, 0.5, 'random' as never]) expect(() => sample(seed)).toThrow(RangeError);
		const [a, b] = Object.values(presets);
		expect([-1, 0, 1, 2].map((t) => lerp(a, b, t))).toEqual([a, a, b, b]);
		const [before, after] = [0.49, 0.51].map((t) => lerp(a, b, t));
		const menus = Object.keys(parameters).filter((key) => parameters[key].type !== 'number');
		expect(menus.every((k) => before[k] === a[k] && after[k] === b[k])).toBe(true);
		for (const design of [...designs, before, after]) validate(design);
		expect(() => lerp(a, b, Number.NaN)).toThrow(RangeError);
	}
});

test('recipes pick deterministically and support extended libraries', () => {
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

test('mesh grammars merge patches, honor geometryKey, stay behind party walls, and flush joints', () => {
	for (const { name, parameters, presets, resolve, build, geometryKey } of meshGrammars) {
		const [, preset, other] = Object.values(presets);
		const patch = { ['bayWidth' in preset ? 'bayWidth' : 'bay']: 4.4 };
		const make = (vol: core.VolumeInput, design: Design) =>
			new Envelope({ name, volume: vol, ...resolve(design) });
		expect(build(make(volume, preset), { lod: 1, params: patch })).toEqual(
			build(make(volume, { ...preset, ...patch }), { lod: 1 })
		);
		expect(() => build(make(volume, preset), { params: { unknown: 1 } })).toThrow(RangeError);
		const live = Object.keys(parameters).filter((key) => parameters[key].cadence === 'uniform');
		const repainted = Object.fromEntries(live.map((key) => [key, other[key]]));
		expect(geometryKey({ ...preset, ...repainted }, 0)).toBe(geometryKey(preset, 0));
		expect(geometryKey({ ...preset, ...patch }, 0)).not.toBe(geometryKey(preset, 0));
		const attached = build(make(partyVolume, preset), { lod: 1 });
		expect([badVertices(attached.opaque), badVertices(attached.glass)]).toEqual([0, 0]);
		expect(attached.opaque.triangleCount + attached.glass.triangleCount).toBe(
			attached.stats.triangles
		);
		expect(partyOverhang(attached)).toBeLessThanOrEqual(1e-4);
		const joint = new Envelope({ ...resolve(preset), capRole: 'joint', baseRole: 'joint' });
		const { positions } = build(joint, { lod: 1 }).opaque;
		let gap = Number.NEGATIVE_INFINITY;
		for (let i = 1; i < positions.length; i += 3)
			gap = Math.max(gap, -positions[i], positions[i] - 13.6);
		expect(gap).toBeLessThanOrEqual(1e-3);
	}
	expect(() => new Envelope({ capRole: 'flat' as never })).toThrow(RangeError);
});

test('Envelope rejects invalid facades, params, and surfaces atomically and ignores equal edits', () => {
	const house = new Envelope({ volume, ...grammars.historic.resolve(), surfaces });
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
	for (const wall of [{ color: -1 }, { color: 1, opacity: 2 }, { color: 1, gloss: 1 }])
		expect(() => house.setValues({ surfaces: { wall } })).toThrow(RangeError);
	expect(() => house.setValues({ position: [0, Number.NaN, 0] })).toThrow(RangeError);
	expect([changes, house.toJSON()]).toEqual([0, saved]);
	house.setParams({ arch: 0.9 });
	expect([changes, house.params]).toEqual([1, { ...rest, bayWidth, arch: 0.9 }]);
});

test('targeted grammar invariants: Brutalist analytic/controls, Industrial LOD, and Tube budgets', () => {
	for (const patch of [{ order: 1.5 }, { cores: 1.5 }, { cut: 0.5 }, { view: 'analytic' }])
		expect(() => grammars.brutalist.resolve(patch as object)).toThrow(RangeError);
	const box = analyticBox(new Envelope({ volume, ...grammars.brutalist.resolve() }));
	expect(box).toHaveProperty('size');
	const party = analyticBox(new Envelope({ volume: partyVolume, ...grammars.brutalist.resolve() }));
	expect(party).toEqual({ reason: 'has a party wall' });
	const foundry = new Envelope({ volume, ...grammars.industrial.resolve('ruhr-foundry') });
	const tris = (detailLevel: number, lod: 0 | 2) =>
		grammars.industrial.build(foundry, { lod, params: { detailLevel } }).stats.triangles;
	const near = [1, 0.7, 0.45, 0.1].map((level) => tris(level, 0));
	expect(near).toEqual([...new Set(near)].sort((a, b) => b - a));
	expect(tris(0, 2)).toBe(tris(1, 2));
	const drum = { shape: 'cylinder', radius: 20, height: 6, segments: 64 } as const;
	const { ring } = new Envelope({ volume: drum }).volume.tiers[0];
	const design = grammars.tube.resolve({ ...grammars.tube.presets.pompidou, skin: 0.5 });
	const stacked = (count: number) => {
		const tiers = Array.from({ length: count }, (_, i) => ({
			ring,
			bottomY: i * 6,
			topY: i * 6 + 6
		}));
		const house = new Envelope({ name: 'house', volume: { tiers }, floorHeight: 3, ...design });
		return grammars.tube.build(house, { lod: 2 }).stats.triangles;
	};
	expect(stacked(7)).toBeLessThanOrEqual(2_000);
	expect(() => stacked(8)).toThrow(RangeError);
});
