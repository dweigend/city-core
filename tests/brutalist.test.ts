/** Headless contracts for Brutalist mesh budgets, closed shells, party planes and input replay. */

import { expect, test } from 'bun:test';
import { DataArrayTexture, OrthographicCamera, Scene } from 'three/webgpu';
import { type AnalyticField, CityScene, Envelope, grammars, type VolumeInput } from '#lib';
import { EnvelopeUniforms } from '#lib/gpu/envelope-style.ts';
import { ANALYTIC_FIELDS } from '#lib/gpu/envelope-style-options.ts';
import { analyticSpec } from '#lib/gpu/facades/analytic/analytic-spec.ts';
import { AnalyticHero } from '#lib/gpu/facades/analytic/index.ts';
import {
	checkVolume,
	circle,
	cylinder,
	extended,
	frontParts,
	meshHash,
	partyVolume,
	slabCrossings,
	splayShift,
	tier,
	variant
} from './brutalist-audit.ts';
import {
	checkCastParts,
	checkStepDrum,
	paneAlignment,
	solarDeviation
} from './brutalist-drum-audit.ts';

const { brutalist } = grammars;
const curated = 'chladni moire voronoi karst crystal cairo girih truchet weave braid meander';
const screens = `${curated} hexagon mondrian`.split(' ');

test('every preset keeps its drum and attached walls within the three mesh budgets', () => {
	const presets = Object.values(brutalist.presets);
	expect(presets.length).toBeGreaterThanOrEqual(57);
	for (const key of ['system', 'finish', 'glass', 'base'] as const) {
		const used = presets.map((preset): string => preset[key]);
		expect(new Set(used)).toEqual(new Set(brutalist.parameters[key].options));
	}
	for (const preset of presets)
		for (const volume of [partyVolume, cylinder]) checkVolume(volume, preset);
});

// Seventeen systems on eleven volumes need more than the default limit of 5 s.
test('extended volumes stay closed, within budget and behind party planes', () => {
	for (const volume of extended)
		for (const system of brutalist.parameters.system.options)
			checkVolume(volume, brutalist.presets[system as 'cobogo'], true);
	for (const volume of [cylinder, extended[1]])
		for (const system of ['ziggurat', 'metabolist', 'solar'] as const)
			checkStepDrum(volume, system);
}, 40_000);

test(
	'cast parts stay manifold and inside slender lots, small drums and low blocks',
	checkCastParts
);

test('a saved isostatic facade restores byte-identical inputs and mesh buffers', () => {
	const scene = new CityScene({ seed: 387 });
	const tower = new Envelope({
		name: 'tower',
		volume: { width: 14, depth: 14, height: 41 },
		datum: 0.6,
		...brutalist.resolve('isostatic')
	});
	scene.add(tower);
	const saved = JSON.stringify(scene.toJSON());
	const restored = CityScene.fromJSON(JSON.parse(saved));
	expect(JSON.stringify(restored.toJSON())).toBe(saved);
	const [envelope] = restored.children;
	if (!(envelope instanceof Envelope)) throw new Error('Missing restored tower');
	expect(meshHash(brutalist.build(envelope))).toEqual(meshHash(brutalist.build(tower)));
});

test('blended and sampled designs are valid, repeatable and buildable', () => {
	const { 'organ-tower': tower, 'shell-market': market } = brutalist.presets;
	expect(brutalist.lerp(tower, market, -1)).toEqual(tower);
	expect(brutalist.lerp(tower, market, 2)).toEqual(market);
	const { order, system, crown } = brutalist.lerp(tower, market, 0.49);
	expect({ order, system }).toEqual({ order: 5, system: 'pleat' });
	expect(crown).toBeCloseTo(4.032);
	for (const t of [Number.NaN, Infinity])
		expect(() => brutalist.lerp(tower, market, t)).toThrow(RangeError);
	expect(() => brutalist.lerp(tower, null as never, 0.5)).toThrow(RangeError);
	for (const seed of [-1, 0.5, 2 ** 32]) expect(() => brutalist.sample(seed)).toThrow(RangeError);
	const designs = Array.from({ length: 12 }, (_, i) => brutalist.sample(i));
	expect(new Set(designs.map((design) => JSON.stringify(design))).size).toBeGreaterThan(8);
	for (const [i, design] of designs.entries()) {
		expect(brutalist.sample(i)).toEqual(design);
		checkVolume(partyVolume, design);
	}
});

test('live surface edits keep the geometry key and structural edits change it', () => {
	const params = { ...brutalist.presets.monolith };
	const key = brutalist.geometryKey(params, 0);
	const live = { finish: 'weathering', tone: 0.9, glow: 0.3, glass: 'mixed' } as const;
	expect(brutalist.geometryKey({ ...params, ...live }, 0)).toBe(key);
	expect(brutalist.geometryKey({ ...params, depth: 1 }, 0)).not.toBe(key);
});

test('a solar block or drum turned by 90 degrees with azimuth 90 answers the world sun like the original', () => {
	const { ring: block } = tier('-12,8.5 12,8.5 12,-8.5 -12,-8.5', 0, 1);
	for (const ring of [block, circle]) {
		expect(solarDeviation(ring, 90)).toBeLessThan(1e-4);
		expect(solarDeviation(ring, 0)).toBeGreaterThan(0.1);
	}
});

test('foreign patterns build the own law of a system and cuts keep their meaning', () => {
	const { system: systems, pattern: patterns } = brutalist.parameters;
	const hash = (system: string, patch: object) => meshHash(variant(system, patch)).join();
	const own = systems.options.flatMap((system) => {
		const auto = hash(system, { pattern: 'auto' });
		const other = patterns.options.filter((pattern) => hash(system, { pattern }) !== auto);
		return other.map((pattern) => `${system}/${pattern}`);
	});
	expect(own).toEqual([
		...['funnel', 'capsule', ...screens].map((pattern) => `cobogo/${pattern}`),
		'acoustic/root',
		'quasicrystal/octagonal',
		'foam/a15'
	]);
	for (const volume of [undefined, extended[8]])
		expect(variant('cobogo', { base: 'battered', cut: 0 }, volume).glass.triangleCount).toBe(0);
	expect(new Set([1, 2, 3].map((cut) => hash('carved', { cut }))).size).toBe(3);
	for (const volume of [undefined, cylinder])
		for (const lod of [0, 1] as const) {
			const orders = [1, 2, 3, 4, 5, 6].map((order) =>
				variant('acoustic', { order }, volume, { lod })
			);
			expect(new Set(orders.map((mesh) => meshHash(mesh).join())).size).toBe(6);
		}
});

// Thirteen screens on three volumes can pass the default limit of 5 s on a busy machine.
test('curated screens and grown pores keep closed walls with their concrete in one piece', () => {
	const { cobogo, trabecular } = brutalist.presets;
	for (const pattern of screens) {
		const screen = { ...cobogo, pattern: pattern as 'moire', base: 'battered' } as const;
		for (const volume of [partyVolume, cylinder, extended[2]]) checkVolume(volume, screen, true);
		const [blind, open] = [0, 1].map((cut) => variant('cobogo', { ...screen, cut }));
		expect([blind, open].map(({ glass }) => glass.triangleCount > 0)).toEqual([false, true]);
		expect([blind, open].map((mesh) => frontParts(mesh, 7))).toEqual([1, 1]);
		expect(slabCrossings(open)).toBe(0);
	}
	const bone = variant('trabecular', { ...trabecular, base: 'battered' });
	expect([frontParts(bone, 7), slabCrossings(bone)]).toEqual([1, 0]);
	const site = { name: 'p0', datum: 0.145, floorHeight: 3.333 };
	const drum = variant('trabecular', { bay: 3.607, depth: 1.097, solid: 0.565 }, cylinder, site);
	const dense = { base: 'battered', bay: 3.2, depth: 2.4, solid: 0.35, gradient: 1, crown: 1.2 };
	const podium = tier('-30,22 30,22 30,-22 -30,-22', 0, 24);
	const stepped = { tiers: [podium, tier('-21,15 21,15 21,-15 -21,-15', 24, 76)] };
	const tower = variant('trabecular', dense, stepped, { ...site, lod: 1 });
	expect([drum, tower].map((mesh) => slabCrossings(mesh, site))).toEqual([0, 0]);
	const hexagons = { ...dense, pattern: 'hexagon', order: 6 };
	for (const volume of [stepped, { width: 0.9000000000000004, depth: 14, height: 17 }])
		for (const at of ([0, 1, 2] as const).map((lod) => ({ lod, floorHeight: 4 })))
			expect(variant('cobogo', hexagons, volume, at).stats.openings).toBeGreaterThan(0);
	// Four walls of 14 m by about 3.5 storeys between base and crown need a pore per two bay-storeys.
	expect(bone.stats.openings).toBeGreaterThanOrEqual((4 * (13.1 / 3.6) * 3.5) / 2);
}, 20_000);

test('hoods and splayed reveals change every LOD of the cell systems and keep shells, slabs and budgets', () => {
	const laws = 'cobogo/hexagon cobogo/mondrian quasicrystal/auto quasicrystal/octagonal';
	for (const law of `${laws} foam/auto foam/a15 trabecular/auto`.split(' ')) {
		const [system, pattern] = law.split('/');
		const design = { ...brutalist.presets[system as 'foam'], pattern: pattern as 'a15' };
		for (const volume of [partyVolume, cylinder, extended[2]]) {
			checkVolume(volume, { ...design, splay: 1 }, true);
			checkVolume(volume, { ...design, splay: -1 }, true);
		}
		const meshes = ([0, 1, 2] as const).flatMap((lod) =>
			[-1, 0, 1].map((splay) => variant(system, { pattern, splay }, undefined, { lod }))
		);
		expect(new Set(meshes.map((mesh) => meshHash(mesh).join())).size).toBe(9);
		// Only the panes of LOD 2 without hoods may cross a slab.
		expect(meshes.slice(0, 7).map((mesh) => slabCrossings(mesh))).toEqual(Array(7).fill(0));
	}
	expect(paneAlignment(variant('cobogo', { splay: -1 }, extended[7]))).toBeGreaterThan(0.9999);
	expect(splayShift({ pattern: 'meander', depth: 0.9, splay: 0.01 })).toBeLessThan(0.00901);
	expect(splayShift({ bay: 9.6, depth: 0.4, splay: 1 }, extended[8])).toBeLessThan(0.40001);
}, 20_000);

test('fractional integer controls and party-wall drums are rejected', () => {
	for (const patch of [{ order: 1.5 }, { cores: 1.5 }, { cut: 0.5 }])
		expect(() => brutalist.resolve(patch)).toThrow(RangeError);
	const edgeRoles = circle.map((_, i) => (i === 0 ? 'party' : 'street'));
	const volume = { ring: circle, bottomY: 0, topY: 23.8, edgeRoles };
	expect(() => variant('isostatic', {}, volume)).toThrow(/drum cannot have a party wall/);
});

test('analytic fields accept plain boxes only and stay out of params and saved scenes', () => {
	const verdict = (volume: VolumeInput, field?: AnalyticField) =>
		analyticSpec(new Envelope({ volume, ...brutalist.resolve() }), field);
	const box = { width: 24, depth: 17, height: 20.4 };
	for (const field of ANALYTIC_FIELDS) expect(verdict(box, field)).toHaveProperty('spec');
	const twist = verdict(box, 'twist');
	if (!('spec' in twist)) throw new Error('Missing twist inputs');
	// Vectors 2 and 8 start with the half widths of the turned walls, vector 12 with the turn per meter.
	const [length, across, rate] = [8, 32, 48].map((i) => twist.spec.payload[i]);
	const [cos, sin] = [Math.cos, Math.sin].map((ratio) => ratio((rate * box.height) / 2));
	expect(across * cos + length * sin).toBeLessThan(box.width / 2);
	expect(across * sin + length * cos).toBeLessThan(box.depth / 2);
	expect(verdict(partyVolume)).toEqual({ reason: 'has a party wall' });
	expect(verdict(extended[0])).toEqual({ reason: 'needs a single tier' });
	for (const volume of [cylinder, extended[2]])
		expect(verdict(volume)).toEqual({ reason: 'needs an upright box' });
	for (const patch of [{ view: 'analytic' }, { analyticField: 'twist' }])
		expect(() => brutalist.resolve(patch as object)).toThrow(RangeError);
	const envelope = new Envelope({ volume: box, ...brutalist.resolve() });
	expect(JSON.stringify(envelope.toJSON())).not.toMatch(/"(view|analyticField)"/);
	const style = Object.assign(new EnvelopeUniforms(), { view: 'analytic' as const });
	const hero = new AnalyticHero(() => new DataArrayTexture());
	expect(hero.track(new Scene(), [envelope], style, new OrthographicCamera())).toBeNull();
	expect(hero.fallback).toBe('needs a perspective camera');
});
