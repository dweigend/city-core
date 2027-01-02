/** Headless contracts for volumes, Envelopes, surfaces, and all facade grammars. */

import { expect, test } from 'bun:test';
import * as THREE from 'three/webgpu';
import * as core from '#lib';
import { EnvelopeOverlay } from '#lib/gpu/envelope-overlay.ts';
import { ShadowReceiver } from '#lib/gpu/shadow-receiver.ts';
import { analyticBox } from '#lib/sim/grammars/brutalist/core/analytic-spec.ts';
import { divideStoreys } from '#lib/sim/grammars/facade/storey-bays.ts';

const { CityScene, Envelope, Flora, grammars, MaterialRole, steppedVolume } = core;
type Design = Record<string, string | number | boolean>;
type DrawnMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardNodeMaterial>;
type Continuous = core.CoordinateGrammar<Design, string, core.GrammarPlan>;

const footprint = [-9, 9].flatMap((x) => [-7, 7].map((z) => [x, x < 0 ? z : -z] as const));
const surfaces = { wall: { color: 0xb5543c }, roof: { color: 0x404040 } } as const;
const volume = { width: 16, depth: 12, height: 12 };
const partyRing = [-5, 5].flatMap((x) => [-5, 5].map((z) => [x, x < 0 ? z : -z] as const));
const edgeRoles = ['party', 'street', 'party', 'side'] as const;
const partyVolume = { ring: partyRing, bottomY: 0, topY: 13.6, edgeRoles };
const { recipes, spectrum, ...meshed } = grammars;
const meshGrammars = Object.values(meshed) as unknown as core.FacadeGrammar<Design>[];
const continuous = [spectrum, ...meshGrammars] as unknown as Continuous[];

/** Restores a scene through its JSON text. */
const restore = (scene: core.CityScene) => CityScene.fromJSON(JSON.parse(JSON.stringify(scene)));

/** Expects a RangeError for every listed input. */
function rejects<Input>(inputs: readonly Input[], edit: (input: Input) => unknown): void {
	for (const input of inputs) expect(() => edit(input)).toThrow(RangeError);
}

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

/** Expects sound buffers that stay between party walls at x = ±5 and joints at y = 0 and 13.6. */
function checkMesh({ opaque, glass, stats }: core.FacadeMesh, joint: core.FacadeMesh): void {
	expect([badVertices(opaque), badVertices(glass)]).toEqual([0, 0]);
	expect(opaque.triangleCount + glass.triangleCount).toBe(stats.triangles);
	const reach = [...opaque.positions, ...glass.positions].filter((_, i) => i % 3 === 0);
	expect(reach.every((x) => Math.abs(x) <= 5.0001)).toBe(true);
	const heights = joint.opaque.positions.filter((_, i) => i % 3 === 1);
	expect(heights.every((y) => y >= -1e-3 && y <= 13.601)).toBe(true);
}

test('steppedVolume, standalone Envelope with Flora, and storey grid bounds hold', () => {
	const stepped = steppedVolume({ footprint, floors: 10, floorHeight: 3, bottomY: 2 });
	const levels = stepped.tiers.flatMap(({ bottomY, topY }) => [bottomY, topY]);
	expect(levels).toEqual([2, 11, 11, 20, 20, 32]);
	const reach = stepped.tiers.map(({ ring }) => Math.max(...ring.map(([x]) => x)));
	expect(reach[0] > reach[1] && reach[1] > reach[2]).toBe(true);
	const pose = { position: [8, 1, -4], rotationY: 0.5, ground: 'terrain' } as const;
	const options = { volume: stepped, floorHeight: 3, datum: 2, roofs: true, surfaces, ...pose };
	const house = new Envelope({ name: 'house', ...options });
	const scene = new CityScene({ seed: 7 }).add(house, new Flora({ name: 'green' }));
	const copy = restore(scene);
	const [green, regrown] = [scene, copy].map(({ children }) => children[1] as core.Flora);
	expect([copy.toJSON(), regrown.plan.stats]).toEqual([scene.toJSON(), green.plan.stats]);
	const steps = [{ floors: 0 }, { storeys: 3 }, { floorHeight: Number.NaN }];
	rejects(steps, (patch) => steppedVolume({ footprint, floors: 6, ...patch }));
	const storeys = { bottomY: 0, topY: 2000, floorHeight: 1, datum: 0 };
	expect(divideStoreys(storeys)).toHaveLength(2000);
	rejects([0.5], (datum) => divideStoreys({ ...storeys, datum }));
	const { build, resolve } = grammars.tube;
	const grids = [{ floorHeight: 1e-7 }, { datum: 1e20 }, { datum: -1e20 }];
	rejects(grids, (grid) => build(new Envelope({ volume, ...resolve(), ...grid }), { lod: 2 }));
});

test('all grammars validate, roundtrip, sample, and blend deterministically', () => {
	for (const grammar of Object.values(grammars)) {
		const [name] = Object.keys(grammar.presets);
		const house = new Envelope({ name: 'house', volume, ...grammar.resolve(name as never) });
		const scene = new CityScene({ seed: 7 }).add(house);
		expect(restore(scene).toJSON()).toEqual(scene.toJSON());
		rejects([{ unknown: 1 }], grammar.validate);
	}
	for (const { parameters, presets, validate, sample, lerp } of continuous) {
		const designs = Array.from({ length: 8 }, (_, seed) => sample(seed));
		expect(designs.map((_, seed) => sample(seed))).toEqual(designs);
		expect(new Set(designs.map((d) => JSON.stringify(d))).size).toBeGreaterThan(5);
		rejects([-1, 0.5, 'random' as never], sample);
		const [a, b] = Object.values(presets);
		expect([-1, 0, 1, 2].map((t) => lerp(a, b, t))).toEqual([a, a, b, b]);
		const [before, after] = [0.49, 0.51].map((t) => lerp(a, b, t));
		const menus = Object.keys(parameters).filter((key) => parameters[key].type !== 'number');
		expect(menus.every((k) => before[k] === a[k] && after[k] === b[k])).toBe(true);
		for (const design of [...designs, before, after]) validate(design);
		rejects([Number.NaN], (t) => lerp(a, b, t));
	}
});

test('recipes pick deterministically and support extended libraries', () => {
	const { rules } = recipes.library.get('brick') ?? {};
	const own = { name: 'own-brick', slot: 'construction', tags: ['own'], rules } as const;
	const options = { seed: 7, library: recipes.library.extend([own]), tags: ['timber'] };
	const { picked, palette } = recipes.pick({ construction: 'own' }, options);
	const plan = recipes.resolve(picked, options);
	expect(plan).toEqual(recipes.resolve({ construction: 'own' }, options));
	expect([picked.construction, plan.surfaces]).toEqual(['own-brick', palette]);
});

test('mesh grammars merge patches, honor geometryKey, stay behind party walls, and flush joints', () => {
	for (const { name, parameters, presets, resolve, build, geometryKey } of meshGrammars) {
		const [, preset, other] = Object.values(presets);
		const patch = { ['bayWidth' in preset ? 'bayWidth' : 'bay']: 4.4 };
		const make = (vol: core.VolumeInput, design: Design) =>
			new Envelope({ name, volume: vol, ...resolve(design) });
		const patched = build(make(volume, { ...preset, ...patch }), { lod: 1 });
		expect(build(make(volume, preset), { lod: 1, params: patch })).toEqual(patched);
		rejects([{ unknown: 1 }], (params) => build(make(volume, preset), { params }));
		const live = Object.keys(parameters).filter((key) => parameters[key].cadence === 'uniform');
		const repainted = Object.fromEntries(live.map((key) => [key, other[key]]));
		expect(geometryKey({ ...preset, ...repainted }, 0)).toBe(geometryKey(preset, 0));
		expect(geometryKey({ ...preset, ...patch }, 0)).not.toBe(geometryKey(preset, 0));
		const joint = new Envelope({ ...resolve(preset), capRole: 'joint', baseRole: 'joint' });
		for (const lod of [0, 1, 2] as const)
			checkMesh(build(make(partyVolume, preset), { lod }), build(joint, { lod }));
	}
	rejects(['flat' as never], (capRole) => new Envelope({ capRole }));
});

test('Envelope rejects invalid facades, params, and surfaces atomically and ignores equal edits', () => {
	const house = new Envelope({ volume, ...grammars.historic.resolve(), surfaces });
	const saved = house.toJSON();
	let changes = 0;
	house.addEventListener('change', () => changes++);
	const { bayWidth, ...rest } = house.params;
	house.setValues({ volume: { ...volume }, params: { ...rest, bayWidth } }).setValues({});
	house.setParams({ bayWidth });
	const designs = [{ bay: 4 }, { arch: 2 }, { arch: 'round' }, null as never];
	rejects(designs, (params) => new Envelope({ facade: 'historic', params }));
	rejects(designs, (params) => Envelope.fromJSON({ ...saved, params }));
	rejects(designs, (params) => house.setValues({ params }));
	rejects(designs, (params) => house.setParams(params));
	rejects(['gothic', 'spectrum', 'eco'], (facade) => house.setValues({ facade }));
	const walls = [{ color: -1 }, { color: 1, opacity: 2 }, { color: 1, gloss: 1 }];
	rejects(walls, (wall) => house.setValues({ surfaces: { wall } }));
	rejects([Number.NaN], (y) => house.setValues({ position: [0, y, 0] }));
	expect([changes, house.toJSON()]).toEqual([0, saved]);
	house.setParams({ arch: 0.9 });
	expect([changes, house.params]).toEqual([1, { ...rest, bayWidth, arch: 0.9 }]);
});

test('live surfaces and styles keep GPU resources, report casters once, and release cleanly', () => {
	const designs = [{}, ...meshGrammars.map(({ resolve }) => resolve())];
	const houses = designs.map((design) => new Envelope({ volume, ...design, surfaces }));
	const scene = new CityScene({ seed: 7 }).add(...houses);
	const overlay = new EnvelopeOverlay({ shadowReceiver: new ShadowReceiver() });
	const [stage, camera] = [new THREE.Scene(), new THREE.PerspectiveCamera()];
	const meshes = () => stage.getObjectsByProperty('isMesh', true) as DrawnMesh[];
	const track = () => [overlay.track(camera), overlay.track(camera)];
	const paint = (color: number) => {
		for (const house of houses) house.setValues({ surfaces: { ...surfaces, wall: { color } } });
		overlay.sync(stage, scene);
		return meshes().map(({ geometry: { uuid, attributes }, material }) => {
			return [uuid, attributes.position.version, material.uuid];
		});
	};
	const ids = paint(0x88aa44);
	expect(track()).toEqual([true, false]);
	expect([paint(0x336699), track()]).toEqual([ids, [false, false]]);
	const entries: unknown[] = [];
	for (const { material } of meshes())
		material.colorNode?.traverse((node) => entries.push(...(Reflect.get(node, 'array') ?? [])));
	expect(entries).toContainEqual(new THREE.Color(0x336699));
	expect(entries).not.toContainEqual(new THREE.Color(0x88aa44));
	const palette = { glass: { color: 1, opacity: 0.5 } };
	for (const edit of [{ palette }, { mass: !overlay.style.mass }, { depth: 0 }])
		expect([Object.assign(overlay.style, edit) && track()]).toEqual([[true, false]]);
	const live = new Set(meshes().flatMap(({ geometry, material }) => [geometry, material]));
	const released = new Set<unknown>();
	for (const item of live as Set<THREE.Material>)
		item.addEventListener('dispose', () => released.add(item));
	overlay.dispose();
	overlay.dispose();
	expect([stage.children.length, released]).toEqual([0, live]);
});

test('targeted grammar invariants: Brutalist analytic/controls, Industrial LOD, and Tube budgets', () => {
	const designs = [{ order: 1.5 }, { cores: 1.5 }, { cut: 0.5 }, { view: 'analytic' }];
	rejects(designs, (patch) => grammars.brutalist.resolve(patch as object));
	const box = (vol: core.VolumeInput) =>
		analyticBox(new Envelope({ volume: vol, ...grammars.brutalist.resolve() }));
	expect(box(volume)).toHaveProperty('size');
	expect(box(partyVolume)).toEqual({ reason: 'has a party wall' });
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
	rejects([8], stacked);
});
