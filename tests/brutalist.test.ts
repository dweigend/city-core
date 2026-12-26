/** Headless contracts for Brutalist mesh budgets, closed shells, party planes and input replay. */

import { expect, test } from 'bun:test';
import { OrthographicCamera, Scene } from 'three/webgpu';
import { type AnalyticField, CityScene, Envelope, grammars, type VolumeInput } from '#lib';
import { EnvelopeUniforms } from '#lib/gpu/envelope-style.ts';
import { AnalyticHero } from '#lib/gpu/facades/analytic-hero.ts';
import { ANALYTIC_FIELDS, analyticSpec } from '#lib/sim/grammars/brutalist/core/analytic-spec.ts';
import {
	checkVolume,
	frontParts,
	meshHash,
	slabCrossings,
	tier,
	variant
} from './brutalist-audit.ts';

const { brutalist } = grammars;
const cylinder = { shape: 'cylinder', radius: 11, height: 23.8, segments: 48 } as const;
const { ring: circle } = new Envelope({ volume: cylinder }).volume.tiers[0];
const attached = ['street', 'party', 'side', 'party'] as const;
const courtyard = ['street', 'court', 'court', 'court', ...attached] as const;
const partyVolume = tier('-5,5 5,5 5,-5 -5,-5', 0, 17, attached);
const screens = 'chladni moire voronoi karst crystal cairo girih truchet weave braid meander'.split(
	' '
);
/** Every volume beyond the single box and drum; party walls lie on the outer footprint. */
const extended: readonly VolumeInput[] = [
	{
		tiers: [
			tier('-6,10 6,10 6,-10 -6,-10', 0, 10.2, attached),
			tier('-6,7 6,7 6,-7 -6,-7', 10.2, 20.4, attached),
			tier('-4,4 4,4 4,-4 -4,-4', 20.4, 31)
		]
	},
	{ tiers: [tier('-15,12 15,12 15,-12 -15,-12', 0, 8), { ring: circle, bottomY: 8, topY: 44 }] },
	tier('-15,11 -5,11 -5,-2 5,-2 5,11 15,11 15,-11 -15,-11', 0, 17, courtyard),
	tier('-14,12 14,12 14,-12 -14,-12 -14,-3 4,-3 4,3 -14,3', 0, 17),
	tier('-11,8 11,8 0,-10', 0, 17, ['street', 'party', 'side']),
	tier('-12,8 12,8 7,-8 -7,-8', 0, 17, attached),
	{ shape: 'prism', sides: 5, radius: 11, height: 17 },
	{ shape: 'pyramid', width: 24, depth: 18, height: 20 },
	{ shape: 'pyramid', width: 24, depth: 18, height: 20, topScale: 0.4 },
	{ shape: 'pyramid', sides: 48, width: 24, depth: 24, height: 24 },
	{ shape: 'sphere', radius: 11, segments: 48, rings: 24 }
];

test('every preset keeps its drum and attached walls within the three mesh budgets', () => {
	const presets = Object.values(brutalist.presets);
	expect(presets.length).toBeGreaterThanOrEqual(24);
	for (const key of ['system', 'finish', 'glass', 'base'] as const) {
		const used = presets.map((preset): string => preset[key]);
		expect(new Set(used)).toEqual(new Set(brutalist.parameters[key].options));
	}
	for (const preset of presets) {
		for (const volume of [partyVolume, cylinder]) checkVolume(volume, preset);
	}
});

// Seventeen systems on eleven volumes need more than the default limit of 5 s.
test('extended volumes stay closed, within budget and behind party planes', () => {
	for (const volume of extended) {
		for (const system of brutalist.parameters.system.options) {
			checkVolume(volume, brutalist.presets[system as 'cobogo'], true);
		}
	}
}, 40_000);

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
	for (const t of [Number.NaN, Infinity]) {
		expect(() => brutalist.lerp(tower, market, t)).toThrow(RangeError);
	}
	for (const seed of [-1, 0.5, 2 ** 32]) {
		expect(() => brutalist.sample(seed)).toThrow(RangeError);
	}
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

test('a solar lot turned by 90 degrees with azimuth 90 answers the world sun like the original', () => {
	const glass = (outline: string, azimuth: number) =>
		variant('solar', { base: 'battered', azimuth }, tier(outline, 0, 20.4)).glass.positions;
	const original = glass('-12,8.5 12,8.5 12,-8.5 -12,-8.5', 0);
	const deviation = (azimuth: number) => {
		const lot = glass('-8.5,-12 -8.5,12 8.5,12 8.5,-12', azimuth);
		if (lot.length !== original.length) return Infinity;
		// As in rotateY(+90 degrees), (x, y, z) moves to (z, y, -x).
		const world = original.map((_, i) => [lot[i + 2], lot[i], -lot[i - 2]][i % 3]);
		return Math.max(...world.map((value, i) => Math.abs(value - original[i])));
	};
	expect(deviation(90)).toBeLessThan(1e-4);
	expect(deviation(0)).toBeGreaterThan(0.1);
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
		'cobogo/funnel',
		'cobogo/capsule',
		...screens.map((pattern) => `cobogo/${pattern}`),
		'acoustic/root',
		'quasicrystal/octagonal',
		'foam/a15'
	]);
	expect(variant('cobogo', { base: 'battered', cut: 0 }).glass.triangleCount).toBe(0);
	expect(new Set([1, 2, 3].map((cut) => hash('carved', { cut }))).size).toBe(3);
});

// Eleven screens on three volumes can pass the default limit of 5 s on a busy machine.
test('curated screens and grown pores keep closed walls with their concrete in one piece', () => {
	const { cobogo, trabecular } = brutalist.presets;
	for (const pattern of screens) {
		const screen = { ...cobogo, pattern: pattern as 'moire', base: 'battered' } as const;
		for (const volume of [partyVolume, cylinder, extended[2]]) checkVolume(volume, screen, true);
		const [blind, open] = [0, 1].map((cut) => variant('cobogo', { ...screen, cut }));
		expect(blind.glass.triangleCount).toBe(0);
		expect(open.glass.triangleCount).toBeGreaterThan(0);
		expect([blind, open].map((mesh) => frontParts(mesh, 7))).toEqual([1, 1]);
		expect(slabCrossings(open)).toBe(0);
	}
	for (const [system, pattern] of [
		['quasicrystal', 'auto'],
		['quasicrystal', 'octagonal'],
		['foam', 'auto'],
		['foam', 'a15']
	])
		expect(slabCrossings(variant(system, { pattern }))).toBe(0);
	const bone = variant('trabecular', { ...trabecular, base: 'battered' });
	expect(frontParts(bone, 7)).toBe(1);
	expect(slabCrossings(bone)).toBe(0);
	// Four walls of 14 m by about 3.5 storeys between base and crown need a pore per two bay-storeys.
	expect(bone.stats.openings).toBeGreaterThanOrEqual((4 * (13.1 / 3.6) * 3.5) / 2);
}, 20_000);

test('fractional integer controls and party-wall drums are rejected', () => {
	for (const patch of [{ order: 1.5 }, { cores: 1.5 }, { cut: 0.5 }]) {
		expect(() => brutalist.resolve(patch)).toThrow(RangeError);
	}
	const edgeRoles = circle.map((_, i) => (i === 0 ? 'party' : 'street'));
	const volume = { ring: circle, bottomY: 0, topY: 23.8, edgeRoles };
	const attached = new Envelope({ volume, ...brutalist.resolve('isostatic') });
	expect(() => brutalist.build(attached)).toThrow(/drum cannot have a party wall/);
});

test('analytic fields accept plain boxes only and stay out of params and saved scenes', () => {
	const verdict = (volume: VolumeInput, field?: AnalyticField) =>
		analyticSpec(new Envelope({ volume, ...brutalist.resolve() }), field);
	const [width, depth, height] = [24, 17, 20.4];
	const box = { width, depth, height };
	for (const field of ANALYTIC_FIELDS) expect(verdict(box, field)).toHaveProperty('spec');
	const twist = verdict(box, 'twist');
	if (!('spec' in twist)) throw new Error('Missing twist inputs');
	// Vectors 2 and 8 start with the half widths of the turned walls, vector 12 with the turn per meter.
	const [length, across, rate] = [8, 32, 48].map((i) => twist.spec.payload[i]);
	const [cos, sin] = [Math.cos, Math.sin].map((ratio) => ratio((rate * height) / 2));
	expect(across * cos + length * sin).toBeLessThan(width / 2);
	expect(across * sin + length * cos).toBeLessThan(depth / 2);
	expect(verdict(partyVolume)).toEqual({ reason: 'has a party wall' });
	expect(verdict(extended[0])).toEqual({ reason: 'needs a single tier' });
	for (const volume of [cylinder, extended[2]])
		expect(verdict(volume)).toEqual({ reason: 'needs an upright box' });
	for (const patch of [{ view: 'analytic' }, { analyticField: 'twist' }])
		expect(() => brutalist.resolve(patch as object)).toThrow(RangeError);
	const saved = JSON.stringify(new Envelope({ volume: box, ...brutalist.resolve() }).toJSON());
	expect(saved).not.toMatch(/"(view|analyticField)"/);
	const style = new EnvelopeUniforms();
	style.view = 'analytic';
	const hero = new AnalyticHero();
	const ortho = new OrthographicCamera(-10, 10, 10, -10, 1, 100);
	expect(
		hero.track(new Scene(), [new Envelope({ volume: box, ...brutalist.resolve() })], style, ortho)
	).toBeNull();
	expect(hero.fallback).toBe('needs a perspective camera');
});
