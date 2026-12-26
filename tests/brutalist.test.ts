/** Headless contracts for Brutalist mesh budgets, closed shells, party planes and input replay. */

import { expect, test } from 'bun:test';
import { CityScene, Envelope, type FacadeMesh, grammars, type Vec2, type VolumeInput } from '#lib';

const { brutalist } = grammars;
const cylinder = { shape: 'cylinder', radius: 11, height: 23.8, segments: 48 } as const;
const { ring: circle } = new Envelope({ volume: cylinder }).volume.tiers[0];
const attached = ['street', 'party', 'side', 'party'] as const;
const courtyard = ['street', 'court', 'court', 'court', ...attached] as const;
type Roles = readonly (typeof courtyard)[number][];
const block = { width: 14, depth: 14, height: 17 };
const partyVolume = tier('-5,5 5,5 5,-5 -5,-5', 0, 17, attached);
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
const budgets = { 0: [60000, 48000], 1: [20000, 14000], 2: [3200, 1600] } as const;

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

// Fourteen systems on eleven volumes need more than the default limit of 5 s.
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
	expect(own).toEqual(['cobogo/funnel', 'cobogo/capsule', 'acoustic/root']);
	expect(variant('cobogo', { base: 'battered', cut: 0 }).glass.triangleCount).toBe(0);
	expect(new Set([1, 2, 3].map((cut) => hash('carved', { cut }))).size).toBe(3);
});

test('fractional integer controls and party-wall drums are rejected', () => {
	for (const patch of [{ order: 1.5 }, { cores: 1.5 }, { cut: 0.5 }]) {
		expect(() => brutalist.resolve(patch)).toThrow(RangeError);
	}
	const edgeRoles = circle.map((_, i) => (i === 0 ? 'party' : 'street'));
	const volume = { ring: circle, bottomY: 0, topY: 23.8, edgeRoles };
	const attached = new Envelope({ volume, ...brutalist.resolve('isostatic') });
	expect(() => brutalist.build(attached)).toThrow(/drum cannot have a party wall/);
});

/** Builds the preset of a system with a patch, by default on a plain block. */
function variant(system: string, patch: object, volume: VolumeInput = block): FacadeMesh {
	const design = { ...brutalist.presets[system as 'cobogo'], ...patch };
	return brutalist.build(new Envelope({ volume, ...brutalist.resolve(design) }));
}

function checkVolume(
	volume: VolumeInput,
	preset: Partial<typeof brutalist.defaults>,
	closed = false
): void {
	const envelope = new Envelope({ volume, ...brutalist.resolve(preset) });
	for (const lod of [0, 1, 2] as const) {
		const mesh = brutalist.build(envelope, { lod });
		const { vertices, triangles } = mesh.stats;
		expect(vertices).toBeGreaterThan(0);
		expect(vertices).toBeLessThanOrEqual(budgets[lod][0]);
		expect(triangles).toBeLessThanOrEqual(budgets[lod][1]);
		expect(partyOverhang(envelope, mesh)).toBeLessThanOrEqual(0);
		if (closed) expect(openEdges(mesh)).toBe(0);
	}
}

/** Greatest distance in meters by which any vertex lies outside a party plane. */
function partyOverhang({ volume }: Envelope, { opaque, glass }: FacadeMesh): number {
	const overhangs = volume.tiers.flatMap(({ ring, edgeRoles }) =>
		ring.flatMap((start, i) => {
			if (edgeRoles?.[i] !== 'party') return [];
			const end = ring[(i + 1) % ring.length];
			return [opaque, glass].map(({ positions }) => overhang(positions, start, end));
		})
	);
	return Math.max(...overhangs);
}

function overhang(positions: Float32Array, [x, z]: Vec2, [endX, endZ]: Vec2): number {
	let area = Number.NEGATIVE_INFINITY;
	for (let i = 0; i < positions.length; i += 3) {
		area = Math.max(area, (positions[i + 2] - z) * (endX - x) - (positions[i] - x) * (endZ - z));
	}
	return area / Math.hypot(endX - x, endZ - z);
}

/** Counts welded edges whose two directions do not cancel, over both streams together. */
function openEdges({ opaque, glass }: FacadeMesh): number {
	const weld = welder(0.00002);
	const balance = new Map<string, number>();
	for (const { positions, indices } of [opaque, glass]) {
		const ids = Array.from({ length: positions.length / 3 }, (_, i) =>
			weld(positions.subarray(i * 3, i * 3 + 3))
		);
		for (let i = 0; i < indices.length; i++) {
			const from = ids[indices[i]];
			const to = ids[indices[i % 3 === 2 ? i - 2 : i + 1]];
			const edge = from < to ? `${from}/${to}` : `${to}/${from}`;
			balance.set(edge, (balance.get(edge) ?? 0) + Math.sign(to - from));
		}
	}
	return [...balance.values()].filter((count) => count !== 0).length;
}

/** Numbers points by the filled cells, so that all points within a tolerance share one id. */
function welder(tolerance: number): (point: Float32Array) => number {
	const cells = new Map<string, number>();
	const corners = Array.from({ length: 8 }, (_, i) => [i & 1, (i >> 1) & 1, i >> 2]);
	return (point) => {
		const keys = corners.map((corner) =>
			corner.map((side, axis) => Math.floor(point[axis] / tolerance / 4 + side - 0.5)).join()
		);
		const id = keys.map((key) => cells.get(key)).find((known) => known !== undefined) ?? cells.size;
		for (const key of keys) if (!cells.has(key)) cells.set(key, id);
		return id;
	};
}

function meshHash(mesh: FacadeMesh): bigint[] {
	return [mesh.opaque, mesh.glass].flatMap(({ positions, normals, uvs, matMeta, indices }) =>
		[positions, normals, uvs, matMeta, indices].map((buffer) => BigInt(Bun.hash(buffer)))
	);
}

/** Builds one vertical tier from `x,z` pairs in meters. */
function tier(outline: string, bottomY: number, topY: number, edgeRoles?: Roles) {
	const ring = outline.split(' ').map((pair) => pair.split(',').map(Number) as [number, number]);
	return { ring, bottomY, topY, ...(edgeRoles && { edgeRoles }) };
}
