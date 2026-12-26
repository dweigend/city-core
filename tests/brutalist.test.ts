/** Headless contracts for Brutalist mesh budgets, party boundaries and input replay. */

import { expect, test } from 'bun:test';
import {
	CityScene,
	Envelope,
	type FacadeMesh,
	grammars,
	type VolumeInput
} from '../src/lib/index.ts';

const { brutalist } = grammars;
const cylinder = { shape: 'cylinder', radius: 11, height: 23.8, segments: 48 } as const;
const partyVolume = {
	ring: [
		[-5, 5],
		[5, 5],
		[5, -5],
		[-5, -5]
	],
	bottomY: 0,
	topY: 17,
	edgeRoles: ['street', 'party', 'side', 'party']
} as const satisfies VolumeInput;
const budgets = [
	[60000, 48000],
	[20000, 14000],
	[3200, 1600]
] as const;

test('all six systems keep their drum and attached walls within the three mesh budgets', () => {
	expect(Object.keys(brutalist.presets)).toHaveLength(6);
	for (const preset of Object.values(brutalist.presets)) {
		for (const volume of [partyVolume, cylinder]) checkVolume(volume, preset);
	}
});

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

test('fractional integer controls, profiled tiers and party-wall drums are rejected', () => {
	expect(() => brutalist.resolve({ order: 1.5 })).toThrow(RangeError);
	expect(() => brutalist.resolve({ cores: 1.5 })).toThrow(RangeError);
	expect(() => brutalist.resolve({ cut: 0.5 })).toThrow(RangeError);
	const plan = brutalist.resolve('isostatic');
	const profiled = new Envelope({
		volume: { shape: 'pyramid', width: 12, depth: 12, height: 17 },
		...plan
	});
	expect(() => brutalist.build(profiled)).toThrow(RangeError);
	const { ring, topY, bottomY } = new Envelope({ volume: cylinder }).volume.tiers[0];
	const edgeRoles = ring.map((_, i) => (i === 0 ? 'party' : 'street'));
	const attached = new Envelope({ volume: { ring, topY, bottomY, edgeRoles }, ...plan });
	expect(() => brutalist.build(attached)).toThrow(/drum cannot have a party wall/);
});

function checkVolume(volume: VolumeInput, preset: Parameters<typeof brutalist.resolve>[0]): void {
	const envelope = new Envelope({ volume, ...brutalist.resolve(preset) });
	for (const lod of [0, 1, 2] as const) {
		const mesh = brutalist.build(envelope, { lod });
		const { vertices, triangles } = mesh.stats;
		expect(vertices).toBeGreaterThan(0);
		expect(vertices).toBeLessThan(65535);
		expect(vertices).toBeLessThanOrEqual(budgets[lod][0]);
		expect(triangles).toBeLessThanOrEqual(budgets[lod][1]);
		if (volume === partyVolume) expect(overhang(mesh)).toBe(0);
	}
}

function overhang(mesh: FacadeMesh): number {
	let distance = 0;
	for (const { positions } of [mesh.opaque, mesh.glass]) {
		for (let i = 0; i < positions.length; i += 3)
			distance = Math.max(distance, Math.abs(positions[i]) - 5);
	}
	return distance;
}

function meshHash(mesh: FacadeMesh): bigint[] {
	return [mesh.opaque, mesh.glass].flatMap(({ positions, normals, uvs, matMeta, indices }) =>
		[positions, normals, uvs, matMeta, indices].map((buffer) =>
			Bun.hash(new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength))
		)
	);
}
