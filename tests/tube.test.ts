/** Headless contracts for Tube meshes on every volume, saved inputs and design coordinates. */

import { expect, test } from 'bun:test';
import { Group, Triangle, Vector3 } from 'three/webgpu';
import {
	CityScene,
	Envelope,
	EnvelopeSet,
	type FacadeMesh,
	type FacadeMeshBuffers,
	grammars,
	MaterialRole,
	type VolumeInput
} from '#lib';
import { PrototypeDraw } from '#lib/gpu/envelope-set-prototype.ts';
import { TubeShading } from '#lib/gpu/facades/tube-material.ts';
import { edgeNormal } from '#lib/sim/envelope/ring-mitre.ts';
import { meshHash, tier } from './brutalist-audit.ts';

const { tube } = grammars;
const { presets, defaults } = tube;
const LODS = [0, 1, 2] as const;
const BUDGETS = [48_000, 14_000, 2_000] as const;
const PARTY_TOLERANCE = 1e-4;
const box = { width: 24, height: 18, depth: 24 };
const drum = { shape: 'cylinder', radius: 10.5, height: 24, segments: 24 } as const;
const { ring } = new Envelope({ volume: drum }).volume.tiers[0];
const stepped = {
	tiers: [
		tier('-13,13 13,13 13,-13 -13,-13', 0, 12),
		tier('-9,9 9,9 9,-9 -9,-9', 12, 21),
		tier('-5,5 5,5 5,-5 -5,-5', 21, 27)
	]
};
const VOLUMES: Readonly<Record<string, VolumeInput>> = {
	box,
	cube: { width: 20, height: 20, depth: 20 },
	pyramid: { shape: 'pyramid', width: 24, depth: 24, height: 22, topScale: 0.25 },
	sphere: { shape: 'sphere', radius: 11, segments: 16, rings: 10 },
	drum,
	lShape: tier('-14,12 14,12 14,0 2,0 2,-12 -14,-12', 0, 16),
	stepped,
	raised: { ...box, bottomY: 7.3 },
	oblique: tier('-10,-10 -10,10 8,10 12,-10', 0, 18, ['side', 'street', 'party', 'party']),
	attachedDrum: {
		ring,
		bottomY: 0,
		topY: 24,
		edgeRoles: ring.map((_, i) => (i > 1 && i < 5 ? 'party' : 'side'))
	}
};

function building(volume: VolumeInput, design: Partial<typeof defaults>, name = 'house') {
	return new Envelope({ name, volume, floorHeight: 3, ...tube.resolve(design) });
}

/** Counts vertices with a non-finite channel, a normal off unit length or a role of the wrong stream. */
function badVertices(stream: FacadeMeshBuffers, isGlass: boolean): number {
	const { positions, normals, uvs, matMeta, vertexCount } = stream;
	let bad = [positions, uvs, matMeta].filter((buffer) => !buffer.every(Number.isFinite)).length;
	for (let i = 0; i < vertexCount; i++) {
		const [x, y, z] = normals.subarray(i * 3, i * 3 + 3);
		const isMatching = (matMeta[i * 4] === MaterialRole.glass) === isGlass;
		if (!isMatching || !(Math.abs(Math.hypot(x, y, z) - 1) < 1e-3)) bad++;
	}
	return bad;
}

/** Counts triangles that face away from the normal of their first corner. */
function flippedTriangles({ positions, normals, indices }: FacadeMeshBuffers): number {
	const [origin, cross, vector] = [new Vector3(), new Vector3(), new Vector3()];
	let flipped = 0;
	for (let i = 0; i < indices.length; i += 3) {
		const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
		origin.fromArray(positions, a);
		cross.fromArray(positions, b).sub(origin).cross(vector.fromArray(positions, c).sub(origin));
		if (cross.dot(vector.fromArray(normals, a)) < -1e-9) flipped++;
	}
	return flipped;
}

/** Area in square meters of all level concrete triangles, which are the roof and floor caps. */
function capArea({ positions, normals, indices, matMeta }: FacadeMeshBuffers): number {
	const at = (i: number) => new Vector3().fromArray(positions, indices[i] * 3);
	return indices.reduce((area, vertex, i) => {
		const isLevel = i % 3 === 0 && Math.abs(normals[vertex * 3 + 1]) > 0.9;
		if (!isLevel || matMeta[vertex * 4 + 1] !== 0) return area;
		return area + new Triangle(at(i), at(i + 1), at(i + 2)).getArea();
	}, 0);
}

/** Largest distance in meters by which a vertex lies in front of a party plane. */
function partyOverhang({ volume }: Envelope, { positions }: FacadeMeshBuffers): number {
	let largest = 0;
	for (const { ring: corners, edgeRoles } of volume.tiers)
		corners.forEach(([x, z], edge) => {
			if (edgeRoles?.[edge] !== 'party') return;
			const [nx, nz] = edgeNormal(corners, edge);
			for (let i = 0; i < positions.length; i += 3) {
				const distance = (positions[i] - x) * nx + (positions[i + 2] - z) * nz;
				largest = Math.max(largest, distance);
			}
		});
	return largest;
}

function checkMesh(envelope: Envelope, { opaque, glass, stats }: FacadeMesh): void {
	expect(opaque.triangleCount).toBeGreaterThan(0);
	for (const stream of [opaque, glass]) {
		expect(badVertices(stream, stream === glass)).toBe(0);
		expect(flippedTriangles(stream)).toBe(0);
		expect(partyOverhang(envelope, stream)).toBeLessThan(PARTY_TOLERANCE);
	}
	expect(stats.triangles).toBe(opaque.triangleCount + glass.triangleCount);
}

test.each(Object.entries(VOLUMES))('presets fill budgets and party planes on: %s', (_, volume) => {
	for (const preset of Object.values(presets)) {
		const envelope = building(volume, preset);
		for (const lod of LODS) {
			const mesh = tube.build(envelope, { lod });
			checkMesh(envelope, mesh);
			expect(mesh.stats.triangles).toBeLessThanOrEqual(BUDGETS[lod]);
			// Distant walls are opaque; their shader imitates the glass.
			expect(lod === 2 || mesh.glass.triangleCount > 0).toBe(true);
		}
	}
});

test.each([0, 1, 2, 3, 4, 5])('caps cover an L-shape beside an inner party wall: %i', (start) => {
	const corners = '-14,12 14,12 14,0 2,0 2,-12 -14,-12'.split(' ');
	const ring = [...corners.slice(start), ...corners.slice(0, start)];
	const roles = ring.map((at) => (at === '2,0' ? 'party' : 'side'));
	const house = building(tier(ring.join(' '), 0, 16, roles), defaults);
	expect(capArea(tube.build(house, { lod: 2 }).opaque)).toBeCloseTo(1056, 2);
});

test('a dense sphere keeps the distant budget', () => {
	const sphere = { shape: 'sphere', radius: 11, segments: 48, rings: 32 } as const;
	const { stats } = tube.build(building(sphere, presets.pompidou), { lod: 2 });
	expect(stats.triangles).toBeLessThanOrEqual(BUDGETS[2]);
});

test('a saved scene restores the inputs and mesh streams, and names vary the design', () => {
	const scene = new CityScene({ seed: 42 });
	for (const [name, preset] of Object.entries(presets)) scene.add(building(stepped, preset, name));
	scene.add(building(stepped, defaults, 'twin'));
	const saved = JSON.stringify(scene.toJSON());
	const restored = CityScene.fromJSON(JSON.parse(saved));
	expect(JSON.stringify(restored.toJSON())).toBe(saved);
	const hashes = ({ children }: CityScene) =>
		children.map((node) => meshHash(tube.build(node as Envelope)));
	const built = hashes(scene);
	expect(hashes(restored)).toEqual(built);
	expect(new Set(built).size).toBe(built.length);
});

test('designs resolve, blend smoothly and sample validly, and invalid inputs are rejected', () => {
	const { pompidou, 'space-frame': cage } = presets;
	expect(tube.resolve({ frame: 0.2 }).params).toEqual({ ...defaults, frame: 0.2 });
	expect(tube.extract({ ...cage, warmth: 1 })).toEqual(cage);
	expect([-1, 2].map((t) => tube.lerp(pompidou, cage, t))).toEqual([pompidou, cage]);
	const middle = tube.lerp(pompidou, cage, 0.5);
	for (const key of ['frame', 'ducts', 'skin', 'transit', 'cantilever', 'bay', 'glow'] as const)
		expect(middle[key]).toBeCloseTo((pompidou[key] + cage[key]) / 2, 9);
	const [before, after] = [0.49, 0.51].map((t) => {
		return tube.build(building(box, tube.lerp(pompidou, cage, t))).stats.triangles;
	});
	expect(Math.abs(after - before) / Math.max(after, before)).toBeLessThan(0.08);

	const designs = Array.from({ length: 16 }, (_, seed) => tube.sample(seed));
	expect(new Set(designs.map((design) => JSON.stringify(design))).size).toBe(designs.length);
	expect(tube.sample(3)).toEqual(designs[3]);
	for (const design of designs) {
		tube.validate(design);
		const envelope = building(box, design);
		checkMesh(envelope, tube.build(envelope, { lod: 1 }));
	}

	const live = { palette: 'crimson', finish: 0.9, glow: 0.1 } as const;
	const keyOf = (patch: object) => tube.geometryKey({ ...pompidou, ...patch }, 0);
	expect(keyOf(live)).toBe(keyOf({}));
	expect(keyOf({ bay: 5 })).not.toBe(keyOf({}));
	const invalid = [{ unknown: 1 }, { bay: 12 }, { frame: -0.1 }, { skin: NaN }, { palette: 'x' }];
	for (const patch of [...invalid, null]) expect(() => tube.validate(patch)).toThrow(RangeError);
	for (const bad of [null as never, { ...cage, ducts: Infinity }]) {
		expect(() => tube.lerp(pompidou, bad, 0.5)).toThrow(RangeError);
		expect(() => tube.lerp(bad, pompidou, 0.5)).toThrow(RangeError);
	}
	expect(() => tube.lerp(pompidou, cage, NaN)).toThrow(RangeError);
	for (const seed of [-1, 0.5, 2 ** 32]) expect(() => tube.sample(seed)).toThrow(RangeError);
});

test('Tube retains all three instance meshes on look edits and releases each material once', () => {
	const house = building(box, defaults);
	const set = new EnvelopeSet({ placements: [{ prototype: house.name, position: [0, 0, 0] }] });
	set.add(house);
	const draw = new PrototypeDraw(new Group(), 'tube');
	function builds(params: Partial<typeof defaults>) {
		set.setValues({ params });
		draw.sync(house, set.resolvedParams(house), 1);
		draw.begin(set.transforms);
		for (const lod of LODS) draw.place(lod, 0, -1);
		draw.finish();
		return draw.buildCount;
	}
	expect(builds({})).toBe(3);
	expect(builds({ palette: 'crimson', finish: 0.1, glow: 1 })).toBe(3);
	expect(builds({ ducts: 1 })).toBe(6);
	draw.dispose();
	for (const instanced of [false, true]) {
		const shading = new TubeShading(instanced);
		let releases = 0;
		for (const pass of new Set([shading.opaque, shading.glass, shading.distant]))
			pass?.addEventListener('dispose', () => releases++);
		shading.dispose();
		shading.dispose();
		expect(releases).toBe(2);
	}
});
