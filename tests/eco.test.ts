/** Headless contracts for Eco meshes, saved inputs, live edits, bubble colonies and instancing. */

import { expect, test } from 'bun:test';
import { Group, Vector3 } from 'three/webgpu';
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
import { EcoShading } from '#lib/gpu/facades/eco-material.ts';
import { assignOverrides, createOverrides } from '#lib/gpu/facades/facade-overrides.ts';
import { meshHash, tier } from './brutalist-audit.ts';

const { eco } = grammars;
const LODS = [0, 1, 2] as const;
const BUDGETS = [40000, 12000, 2000] as const;
const box = { width: 24, height: 18, depth: 24 };
const drum = { shape: 'cylinder', radius: 10.5, height: 24, segments: 24 } as const;
const steps = [
	tier('-13,10 13,10 13,-10 -13,-10', 0, 12),
	tier('-9,7.5 9,7.5 9,-7.5 -9,-7.5', 12, 21),
	tier('-5.5,5 5.5,5 5.5,-5 -5.5,-5', 21, 27)
];
const tiers = { tiers: steps };
const { ring } = new Envelope({ volume: drum }).volume.tiers[0];
const roles = ring.map((_, i) => (i === 2 ? 'party' : 'side'));
const attachedDrum = { ring, bottomY: 0, topY: 24, edgeRoles: roles };
const trapezoid = tier('-10,-10 -10,10 8,10 12,-10', 0, 18, roles.slice(0, 4));

function building(volume: VolumeInput, design: Partial<typeof eco.defaults>, name = 'house') {
	return new Envelope({ name, volume, floorHeight: 3, ...eco.resolve(design) });
}

/** Counts vertices with a non-finite channel, a normal off unit length or an unknown role. */
function badVertices({ positions, normals, uvs, matMeta, vertexCount }: FacadeMeshBuffers): number {
	let bad = [positions, uvs, matMeta].filter((buffer) => !buffer.every(Number.isFinite)).length;
	for (let i = 0; i < vertexCount; i++) {
		const [x, y, z] = normals.subarray(i * 3, i * 3 + 3);
		const role = matMeta[i * 4];
		const isKnown = Number.isInteger(role) && role >= 0 && role <= MaterialRole.distant;
		if (!isKnown || !(Math.abs(Math.hypot(x, y, z) - 1) < 1e-3)) bad++;
	}
	return bad;
}

/** Check winding against each normal and return the signed volume in cubic meters. */
function checkTriangles({ positions, normals, indices }: FacadeMeshBuffers): number {
	const [origin, cross, vector] = [new Vector3(), new Vector3(), new Vector3()];
	let volume = 0;
	let bad = 0;
	for (let i = 0; i < indices.length; i += 3) {
		const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
		origin.fromArray(positions, a);
		cross.fromArray(positions, b).sub(origin).cross(vector.fromArray(positions, c).sub(origin));
		volume += origin.dot(cross);
		const outward = (at: number) => cross.dot(vector.fromArray(normals, at)) > 0;
		if (!outward(a) || !outward(b) || !outward(c)) bad++;
	}
	expect(bad).toBe(0);
	return volume / 6;
}

function checkMesh({ opaque, glass, stats }: FacadeMesh): void {
	expect([opaque, glass].map(badVertices)).toEqual([0, 0]);
	expect(checkTriangles(opaque)).toBeGreaterThan(0);
	checkTriangles(glass);
	expect(stats.triangles).toBe(opaque.triangleCount + glass.triangleCount);
}

/** Expects no vertex of a stream in front of a party wall; all distances are in meters. */
function checkParties({ roots }: Envelope, { positions: at }: FacadeMeshBuffers): void {
	const walls = roots.filter(({ context }) => context.edgeRole === 'party');
	const overhangs = walls.flatMap(({ origin: [x0, , z0], w }) =>
		Array.from(at, (x, i) => (i % 3 ? 0 : (x - x0) * w[0] + (at[i + 2] - z0) * w[2]))
	);
	expect(overhangs.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(1e-4);
}

/** Expects valid meshes behind party walls at every LOD, on a box also within the budgets. */
function checkLods(volume: VolumeInput, design: Partial<typeof eco.defaults>): void {
	const envelope = building(volume, design);
	for (const lod of LODS) {
		const mesh = eco.build(envelope, { lod });
		checkMesh(mesh);
		for (const stream of [mesh.opaque, mesh.glass]) checkParties(envelope, stream);
		if (volume === box) expect(mesh.stats.triangles).toBeLessThan(BUDGETS[lod]);
	}
}

/** Counts directed edges of the bio-bubbles that lack exactly one opposite partner. */
function openBubbleEdges({ glass }: FacadeMesh): { open: number; edges: number } {
	const { positions, matMeta, indices } = glass;
	const uses = new Map<string, number>();
	const point = (id: number) => positions.subarray(id * 3, id * 3 + 3).join();
	for (let i = 0; i < indices.length; i++) {
		if (matMeta[indices[i] * 4] !== MaterialRole.accent) continue;
		const edge = `${point(indices[i])}/${point(indices[i % 3 === 2 ? i - 2 : i + 1])}`;
		uses.set(edge, (uses.get(edge) ?? 0) + 1);
	}
	const isOpen = ([edge, count]: [string, number]) =>
		count !== 1 || uses.get(edge.split('/').reverse().join('/')) !== 1;
	return { open: [...uses].filter(isOpen).length, edges: uses.size };
}

test('every preset builds valid meshes within the box budgets and behind party walls', () => {
	const presets = Object.values(eco.presets);
	expect(presets).toHaveLength(60);
	for (const key of ['system', 'finish', 'base', 'crown'] as const) {
		const used = presets.map((preset): string => preset[key]);
		expect(new Set(used)).toEqual(new Set(eco.parameters[key].options));
	}
	for (const volume of [box, tiers, drum, trapezoid, attachedDrum])
		for (const preset of presets) checkLods(volume, preset);
	const pyramid = { shape: 'pyramid', width: 24, depth: 18, height: 20 } as const;
	const house = building(pyramid, { system: 'brick-wave', base: 'piloti', bay: 4 });
	const { positions, normals, matMeta, uvs, vertexCount } = eco.build(house, { lod: 2 }).opaque;
	const front = Array.from({ length: vertexCount }, (_, i) => i).filter(
		(i) => matMeta[i * 4] === MaterialRole.distant && normals[i * 3 + 2] === 1
	);
	const roof = front.filter((i) => positions[i * 3 + 1] === 20);
	const point = (i: number) => positions.slice(i * 3, i * 3 + 3).join();
	expect(roof.map(point).sort()).toEqual(['-12,20,9', '12,20,9']);
	const hall = front.filter((i) => positions[i * 3 + 1] < 3);
	expect(hall).toHaveLength(12);
	for (const i of hall) {
		const x = positions[i * 3];
		expect(uvs[i * 2]).toBe(Math.round((x + 12) / 4));
		expect(uvs[i * 2 + 1]).toBe(positions[i * 3 + 1] === 0 ? 0 : 1);
	}
}, 60_000);

test('a saved scene restores the inputs and mesh streams of all systems', () => {
	const scene = new CityScene({ seed: 42 });
	for (const system of eco.parameters.system.options)
		scene.add(building(tiers, eco.presets[system as 'brick-wave'], system));
	const saved = JSON.stringify(scene.toJSON());
	const restored = CityScene.fromJSON(JSON.parse(saved));
	expect(JSON.stringify(restored.toJSON())).toBe(saved);
	const hashes = ({ children }: CityScene) =>
		children.map((node) => meshHash(eco.build(node as Envelope)));
	expect(hashes(restored)).toEqual(hashes(scene));
});

test('blended and sampled designs are valid and invalid inputs are rejected', () => {
	const { 'bamboo-arch': arch, 'diagrid-exo': frame } = eco.presets;
	expect([-1, 2].map((t) => eco.lerp(arch, frame, t))).toEqual([arch, frame]);
	expect(eco.lerp({ ...arch, order: 1 }, { ...frame, order: 4 }, 0.4).order).toBe(2);
	const designs = Array.from({ length: 12 }, (_, i) => eco.sample(i));
	expect(new Set(designs.map(({ system }) => system)).size).toBeGreaterThan(5);
	for (const design of designs) checkMesh(eco.build(building(box, design)));
	for (const t of [Number.NaN, Infinity])
		expect(() => eco.lerp(arch, frame, t)).toThrow(RangeError);
	for (const bad of [{ ...frame, bay: 99 }, null as never])
		expect(() => eco.lerp(arch, bad, 0.5)).toThrow(RangeError);
	for (const seed of [-1, 0.5, 2 ** 32]) expect(() => eco.sample(seed)).toThrow(RangeError);
	const invalid = [{ unknown: 1 }, { bay: 12 }, { order: 1.5 }, { system: 'monolith' }, null];
	for (const patch of invalid) expect(() => eco.validate(patch)).toThrow(RangeError);
	for (const options of [2, [], null])
		expect(() => eco.build(building(box, frame), options as never)).toThrow(RangeError);
});

test('bio-bubbles cross the joints of a drum as whole closed bodies', () => {
	const { 'symbiotic-chalices': chalices, 'algae-pbr': algae } = eco.presets;
	for (const design of [chalices, { ...algae, pattern: 'voronoi' } as const]) {
		const { open, edges } = openBubbleEdges(eco.build(building(drum, design)));
		expect(edges).toBeGreaterThan(1000);
		expect(open).toBe(0);
	}
});

test('live surface edits keep instanced prototypes and structural edits rebuild them', () => {
	const prototype = building(box, eco.presets['algae-pbr']);
	const placements = [0, 1].map((i) => ({ prototype: 'house', position: [i * 40, 0, 0] as const }));
	const set = new EnvelopeSet({ placements });
	set.add(prototype);
	const draw = new PrototypeDraw(new Group(), 'eco');
	const builds = (params: Partial<typeof eco.defaults>) => {
		set.setValues({ params });
		draw.sync(prototype, set.resolvedParams(prototype), placements.length);
		draw.begin(set.transforms);
		for (const lod of LODS) for (const i of [0, 1]) draw.place(lod, i, i / 2);
		draw.finish();
		return draw.buildCount;
	};
	expect(builds({})).toBe(3);
	expect(builds({ finish: 'earth', tone: 0.9, glow: 0.3 })).toBe(3);
	expect(builds({ depth: 1.9 })).toBe(6);
	draw.dispose();
});

test('Eco shading validates live values, disposes once and accepts no structural override', () => {
	for (const instanced of [false, true]) {
		const shading = new EcoShading(instanced);
		let disposals = 0;
		for (const material of new Set([shading.opaque, shading.glass]))
			material.addEventListener('dispose', () => disposals++);
		shading.setValues(eco.presets['symbiotic-chalices']);
		expect(() => shading.setValues({ ...eco.defaults, tone: 2 })).toThrow(RangeError);
		shading.dispose();
		shading.dispose();
		expect(disposals).toBe(instanced ? 1 : 2);
	}
	const overrides = createOverrides();
	for (const [key, { cadence }] of Object.entries(eco.parameters)) {
		if (cadence === 'uniform') continue;
		expect(() => assignOverrides(overrides, { warmth: 1, [key]: 1 })).toThrow(/not uniform/);
	}
	expect(overrides).toEqual({ warmth: null, chroma: null });
});
