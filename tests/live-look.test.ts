/** Contracts of savable Envelope `surfaces` and live stage edits: A3 inputs, A8 uniforms only. */

import { expect, test } from 'bun:test';
import type { Object3D } from 'three/webgpu';
import { Color, DirectionalLight, Fog, Mesh, PerspectiveCamera, Scene } from 'three/webgpu';
import { EnvelopeOverlay } from '#lib/gpu/envelope-overlay.ts';
import { ShadowReceiver } from '#lib/gpu/shadow-receiver.ts';
import { StageAtmosphere } from '#lib/gpu/stage-atmosphere.ts';
import { SunShadowWindow } from '#lib/gpu/sun-shadow-window.ts';
import { Buildings, CityScene, Envelope, grammars, MaterialRole } from '../src/lib/index.ts';

const volume = { width: 12, height: 14, depth: 12 };

test('surfaces stay with their Envelope through JSON and live edits', () => {
	const scene = new CityScene({ seed: 42 });
	const clay = { wall: { color: 0xb5543c, pattern: 'brick' }, roof: { color: 0x404040 } } as const;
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

	first.setValues({ surfaces: { ...clay, wall: { color: 0x88aa44 } } });
	overlay.sync(stage, scene);
	expect(overlay.track(new PerspectiveCamera())).toBe(true); // First frame reports the casters.
	expect(walls().map(({ color }) => color)).toEqual([0x88aa44, 0x336699, null]);
	expect(walls().map(({ geometry }) => geometry)).toEqual(before.map(({ geometry }) => geometry));

	first.setValues({ surfaces: {} });
	overlay.sync(stage, scene);
	expect(walls().map(({ color }) => color)).toEqual([null, 0x336699, null]);
	overlay.dispose();
});

test('Historic surfaces edit live per house without touching its geometry or materials', () => {
	const scene = new CityScene({ seed: 42 });
	const design = { volume, floorHeight: 3.4, ...grammars.historic.resolve() };
	const first = new Envelope({ name: 'first', ...design, surfaces: { wall: { color: 0xb5543c } } });
	const second = new Envelope({ name: 'second', ...design });
	scene.add(first, second);
	const overlay = new EnvelopeOverlay({ shadowReceiver: new ShadowReceiver() });
	const stage = new Scene();
	expect(overlay.sync(stage, scene)).toBe(true);
	const houses = () => stage.children.map(historicHouse);
	const before = houses();
	const look = () => houses().map(({ styled, colors }) => [styled, colors[MaterialRole.wall]]);
	const [, plain] = look();
	expect(look()).toEqual([[1 << MaterialRole.wall, 0xb5543c], plain]);
	expect(plain[0]).toBe(0);

	first.setValues({ surfaces: { wall: { color: 0x88aa44 }, roof: { color: 0x202020 } } });
	expect(overlay.sync(stage, scene)).toBe(false);
	const styled = (1 << MaterialRole.wall) | (1 << MaterialRole.roof);
	expect(look()).toEqual([[styled, 0x88aa44], plain]);
	first.setValues({ surfaces: {} });
	expect(overlay.sync(stage, scene)).toBe(false);
	expect(look().map(([mask]) => mask)).toEqual([0, 0]);
	expect(houses().map(({ buffers }) => buffers)).toEqual(before.map(({ buffers }) => buffers));
	overlay.dispose();
});

test('every mesh grammar takes its surface roles live and keeps its buffers', () => {
	const scene = new CityScene({ seed: 42 });
	const { recipes: _rules, spectrum: _cells, ...meshed } = grammars;
	const houses = Object.values(meshed).map(({ name, resolve }) => {
		return new Envelope({ name, volume, ...resolve() });
	});
	scene.add(...houses);
	const overlay = new EnvelopeOverlay({ shadowReceiver: new ShadowReceiver() });
	const stage = new Scene();
	overlay.sync(stage, scene);
	const buffers = () => stage.children.map((draw) => historicHouse(draw).buffers);
	const before = buffers();
	const finish = { color: 0x336699 };
	const surfaces = { wall: finish, roof: finish, trim: finish, glass: finish, metal: finish };
	for (const house of houses) {
		const saved = house.setValues({ surfaces }).toJSON();
		expect(Envelope.fromJSON(saved).surfaces).toEqual(surfaces);
		for (const key of ['Wall', 'distant', 'wal']) {
			const wrong = { surfaces: { [key]: finish } };
			expect(() => house.setValues(wrong)).toThrow(`'${key}'`);
			expect(() => Envelope.fromJSON({ ...saved, ...wrong })).toThrow(RangeError);
		}
		expect(house.toJSON()).toEqual(saved);
	}
	expect([overlay.sync(stage, scene), buffers()]).toEqual([false, before]);
	overlay.dispose();
});

test('live stage patches keep omitted inputs and reject invalid ones as a whole', () => {
	const stage = new Scene();
	const output = { toneMappingExposure: 0 };
	const haze = { near: 10, far: 20 };
	const sun = new DirectionalLight();
	const shadows = new SunShadowWindow(sun, new ShadowReceiver());
	const atmosphere = new StageAtmosphere(stage, output, shadows, { fog: haze });
	haze.near = 15; // The stage keeps its own copy.
	const { fog } = stage;
	const state = () => ({
		background: stage.background instanceof Color ? stage.background.getHex() : stage.background,
		fog:
			stage.fog instanceof Fog ? [stage.fog.color.getHex(), stage.fog.near, stage.fog.far] : null,
		exposure: output.toneMappingExposure
	});
	atmosphere.set({ background: 0x102030, exposure: 2 });
	expect(state()).toEqual({ background: 0x102030, fog: [0x102030, 10, 20], exposure: 2 });
	expect(stage.fog).toBe(fog); // A new fog would recompile every lit material.
	atmosphere.set({ sun: { azimuth: 0, elevation: 0.5, distance: 10 } });
	atmosphere.setSun({ azimuth: Math.PI / 2, intensity: 3 });
	const aim = () => [...sun.position.toArray().map((value) => value.toFixed(3)), sun.intensity];
	expect(aim()).toEqual(['8.776', '4.794', '0.000', 3]);
	expect(() => atmosphere.set({ sun: { intensity: 9 }, exposure: 0 })).toThrow(RangeError);
	atmosphere.setSun({ position: [0, 3, 4] });
	expect(() => atmosphere.set({ background: 1, sun: { targetY: 1e200 } })).toThrow(RangeError);
	atmosphere.setSun({ targetY: -5 });
	atmosphere.setSun({ position: [0, 0, 0] }); // Valid against merged targetY = -5.
	expect(() => atmosphere.setSun({ position: [0, -5, 0] })).toThrow(RangeError);
	atmosphere.setSun({ position: [0, 3, 4], targetY: 0 });
	atmosphere.setSun({ azimuth: Math.PI / 2 }); // The position becomes angles and keeps its height.
	expect(aim()).toEqual(['8.000', '6.000', '0.000', 3]);
	const invalid = [{ fog: { near: 9, far: 3 } }, { background: -1 }, { exposure: 0 }];
	for (const patch of [...invalid, { toneMapping: 'none' }])
		expect(() => atmosphere.set({ background: 1, ...patch })).toThrow(RangeError);
	expect(state()).toEqual({ background: 0x102030, fog: [0x102030, 10, 20], exposure: 2 });
	atmosphere.set({ fog: false, background: null });
	expect(state()).toEqual({ background: null, fog: null, exposure: 2 });
});

test('invalid surfaces leave an Envelope unchanged', () => {
	const house = new Envelope({ volume, surfaces: { Wall: { color: 1 } } });
	const saved = house.toJSON();
	for (const Wall of [{ color: -1 }, { color: 1, opacity: 2 }, { color: 1, gloss: 1 }])
		expect(() => house.setValues({ surfaces: { Wall } })).toThrow(RangeError);
	expect(house.toJSON()).toEqual(saved);
	const badRule = { Wall: { split: 'y', parts: [['A', { param: 'nope' }]] } } as const;
	const buildings = new Buildings();
	expect(() => buildings.setValues({ rules: badRule })).toThrow(RangeError);
	expect(() => new Buildings({ ...grammars.historic.resolve(), rules: badRule })).toThrow(
		RangeError
	);
	expect(buildings.toJSON()).toEqual({ kind: 'Buildings' });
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

/** Buffer identities and upload versions of a Historic draw, and the finishes its shader reads. */
function historicHouse(draw: Object3D) {
	const buffers: (string | number)[] = [];
	let colors: number[] = [];
	let styled = -1;
	draw.traverse((object) => {
		if (!(object instanceof Mesh)) return;
		const { position } = object.geometry.attributes;
		buffers.push(object.geometry.uuid, position.version, object.material.uuid);
		object.material.colorNode.traverse(
			(node: { array?: unknown[]; nodeType?: string; value?: unknown }) => {
				if (node.array?.[0] instanceof Color)
					colors = node.array.map((color) => (color as Color).getHex());
				if (node.nodeType === 'uint' && typeof node.value === 'number' && 'groupNode' in node)
					styled = node.value;
			}
		);
	});
	return { buffers, colors, styled };
}
