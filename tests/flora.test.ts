/** Headless contracts for Flora inputs, live cadence, ecology, plant physics and overlay teardown. */

import { expect, test } from 'bun:test';
import { type BufferGeometry, Mesh, Scene, Triangle, Vector3, WebGPURenderer } from 'three/webgpu';
import {
	CityScene,
	ElasticWindSim,
	Envelope,
	Flora,
	type FloraOptions,
	type FloraPlan,
	grammars,
	PioneerWindSim,
	TreeMotionSim,
	windField,
	XpbdCpuSolver
} from '#lib';
import { createCrownGeometry } from '#lib/gpu/flora/craft/crown-lobes.ts';
import { FloraOverlay } from '#lib/gpu/flora/flora-overlay.ts';
import { ShadowReceiver } from '#lib/gpu/shadow-receiver.ts';
import { ringContains } from '#lib/sim/flora/contracts/ring-geometry.ts';
import { tier } from './brutalist-audit.ts';

const { recipes, eco, historic } = grammars;
const FRAME = 1 / 60;
/** Most calm frames before a simulation has to rest. */
const MAX_SETTLING = 3600;

/** Stepped recipe house, attached historic house and a terraced eco house. */
function buildStreet(options: FloraOptions = {}) {
	const scene = new CityScene({ seed: 42 });
	const west = {
		tiers: [
			tier('-20,-5 -20,5 -10,5 -10,-5', 0, 7.2, ['side', 'street', 'party', 'court']),
			tier('-20,-5 -20,1 -10,1 -10,-5', 7.2, 14.4, ['side', 'street', 'party', 'court'])
		]
	};
	const center = tier('-10,-5 -10,5 0,5 0,-5', 0, 14.4, ['party', 'street', 'side', 'court']);
	const east = tier('10,-6 10,6 26,6 26,-6', 0, 10.2);
	const roofs = { roofs: true, floorHeight: 3.6 };
	const terrace = new Envelope({
		...{ name: 'east', volume: east, roofs: true, floorHeight: 3.4 },
		...eco.resolve('wave-terrace')
	});
	const flora = new Flora({ name: 'greening', ...options });
	scene.add(
		new Envelope({ name: 'west', volume: west, ...roofs, ...recipes.resolve('limestone-classic') }),
		new Envelope({ name: 'center', volume: center, ...roofs, ...historic.resolve() }),
		terrace,
		flora
	);
	return { scene, flora, terrace };
}

/** Names of all plan layers that differ between two plans. */
function changedLayers(before: FloraPlan, after: FloraPlan): string[] {
	const { stats: _stats, structuralKey: _key, revisions: _revisions, ...layers } = before;
	return Object.entries(layers).flatMap(([name, layer]) =>
		layer === Reflect.get(after, name) ? [] : name
	);
}

/** Triangles of a crown that face the middle of their own foliage pad. */
function inwardTriangles(geometry: BufferGeometry): number {
	const position = geometry.getAttribute('position');
	const index = Array.from(geometry.getIndex()?.array ?? []);
	const corner = (vertex: number) => new Vector3().fromBufferAttribute(position, vertex);
	const padSize = new Set(index.slice(0, 45)).size;
	return index.filter((vertex, i) => {
		if (i % 3 !== 0) return false;
		const first = Math.floor(vertex / padSize) * padSize;
		const middle = new Vector3();
		for (let k = 0; k < padSize; k++) middle.addScaledVector(corner(first + k), 1 / padSize);
		const facet = new Triangle(corner(vertex), corner(index[i + 1]), corner(index[i + 2]));
		return facet.getNormal(new Vector3()).dot(facet.getMidpoint(new Vector3()).sub(middle)) <= 0;
	}).length;
}

test('saved inputs derive the same plants, live inputs keep the plan and edits stay local', () => {
	const { scene, flora, terrace } = buildStreet({ rainfall: 0.6, dayOfYear: 200, windDir: 80 });
	const saved = JSON.stringify(scene.toJSON());
	const restored = CityScene.fromJSON(JSON.parse(saved));
	expect(JSON.stringify(restored.toJSON())).toBe(saved);
	expect(flora.toJSON()).toMatchObject({ rainfall: 0.6, dayOfYear: 200, windDir: 80 });
	const { plan } = flora;
	const copy = (restored.children.at(-1) as Flora).plan;
	expect(copy.structuralKey).toBe(plan.structuralKey);
	for (const layer of ['climbing', 'pioneers', 'blossoms', 'tree'] as const)
		expect(copy[layer]).toEqual(plan[layer]);

	flora.setValues({ dayOfYear: 20, years: 3 });
	terrace.setValues({ params: { ...terrace.params, finish: 'solarpunk' } });
	expect(flora.plan).toBe(plan);
	expect(flora.growth.climbers).toBeLessThan(0.1);
	const pioneering = flora.setValues({ pioneers: 0.3 }).plan;
	expect(changedLayers(plan, pioneering)).toEqual(['pioneers']);
	const blooming = flora.setValues({ blossoms: 0.2 }).plan;
	expect(changedLayers(pioneering, blooming)).toEqual(['blossoms']);
	const dry = flora.setValues({ rainfall: 0.1 }).plan;
	for (const layer of ['surfaces', 'hanging', 'deck', 'tree'] as const)
		expect(dry[layer]).toBe(blooming[layer]);

	const invalid = [{ rainfall: 1.1 }, { years: 31 }, { dayOfYear: Number.NaN }, { bogus: 1 }];
	for (const patch of [...invalid, { ecoHardware: 1 }, null]) {
		expect(() => new Flora(patch as never)).toThrow(RangeError);
		expect(() => flora.setValues(patch as never)).toThrow(RangeError);
	}
	expect(flora.plan).toBe(dry);
	const { style } = new FloraOverlay({ shadowReceiver: new ShadowReceiver() });
	const looks = { style: 'neon', abstraction: -0.1, wind: 1.6, years: 31, showWater: 1 };
	for (const [key, value] of Object.entries(looks))
		expect(() => Object.assign(style, { [key]: value })).toThrow(RangeError);
});

/** Expects every climber cluster to face away from its wall and to match the species of its host. */
function checkClimberBlossoms({ climbing, blossoms }: FloraPlan): void {
	const { count, clusters } = blossoms.climbing;
	expect(count).toBeGreaterThan(50);
	for (let i = 0; i < count; i++) {
		const [host, , heading, , species] = clusters.subarray(i * 12, i * 12 + 5);
		const [nx, , nz] = climbing.meta.subarray(host * 12, host * 12 + 3);
		expect(Math.cos(heading) * nx + Math.sin(heading) * nz).toBeGreaterThan(0);
		expect(species).toBe(climbing.species[host]);
	}
}

/** Expects the water station of the eco house in front of the steps that its facade builds. */
function checkWaterStation({ hardware }: FloraPlan, terrace: Envelope): void {
	const algae = hardware.items.find(({ kind, key }) => kind === 'algae' && key.startsWith('east'));
	const cistern = hardware.cisterns.find(({ building }) => building === 'east');
	if (!algae || !cistern) throw new Error('The eco house has no water station');
	const front = ([x, , z]: ArrayLike<number> & Iterable<number>) => x * algae.w[0] + z * algae.w[2];
	const { positions } = eco.build(terrace).opaque;
	let steps = -Infinity;
	for (let i = 0; i < positions.length; i += 3)
		if (positions[i + 1] < 1.3) steps = Math.max(steps, front(positions.subarray(i, i + 3)));
	expect(front(algae.origin)).toBeGreaterThan(steps);
	expect(front(cistern.position) - cistern.radius).toBeGreaterThan(steps);
}

test('plants grow on open lit surfaces, water is conserved and hardware stands clear', () => {
	const { flora, terrace } = buildStreet();
	const {
		plan,
		plan: { surfaces, hydrology, succession, hardware }
	} = flora;
	// Two tiers of the west house and one edge of the center house touch a neighbor.
	expect(plan.stats.skippedPartyWalls).toBe(3);
	for (const { key, origin, u, w, width, height, openings } of surfaces.walls) {
		// Every top story has windows that its plants must know.
		expect(Math.max(...openings.map(({ v1 }) => v1))).toBeGreaterThan(height - 2);
		const [x, z] = [0, 2].map((axis) => origin[axis] + (u[axis] * width) / 2 + w[axis] * 0.5);
		const blocking = surfaces.occluders.filter(
			({ ring, bottomY, topY }) =>
				origin[1] + 1 > bottomY && origin[1] + 1 < topY && ringContains(ring, x, z)
		);
		expect(blocking).toEqual([]);
		// Direct sun never reaches a wall that faces due north.
		const sunlight = Math.max(...(hydrology.surfaces.get(key)?.sunlight.data ?? []));
		if (w[2] > -0.99) expect(sunlight).toBeGreaterThan(0);
	}
	for (const { key } of surfaces.decks)
		expect(hydrology.surfaces.get(key)?.sunlight.data.some((value) => value > 0)).toBe(true);
	expect(hydrology.massBalance.inputLiters).toBeGreaterThan(0);
	expect(Math.abs(hydrology.massBalance.relativeError)).toBeLessThan(1e-6);
	const births = succession.cohorts.map(({ birthYear }) => birthYear);
	expect(Math.max(...births)).toBeWithin(10, 30.01);
	expect(succession.shannonIndex).toBeGreaterThan(1);
	checkClimberBlossoms(plan);
	checkWaterStation(plan, terrace);
	const kinds = hardware.items.map(({ kind }) => kind);
	expect(kinds).toEqual(expect.arrayContaining(['trellis', 'habitat', 'pergola', 'tree-pit']));
	const bare = flora.setValues({ ecoHardware: false }).plan.hardware;
	expect([bare.items, bare.cisterns]).toEqual([[], []]);
	for (const form of ['puff', 'dome'] as const)
		expect(inwardTriangles(createCrownGeometry(form))).toBe(0);
});

/** Expects a visible, bounded sway in a storm, then rest without uploads once the wind stops. */
function checkSway(sim: Pick<ElasticWindSim, 'step'>, values: Float32Array, limit: number): void {
	const [storm, calm] = [1.5, 0].map((strength) => windField({ strength }));
	const rest = values.slice();
	for (let frame = 0; frame < 60; frame++) expect(sim.step(FRAME, storm)).toBe(true);
	expect(values.every(Number.isFinite)).toBe(true);
	const shift = values.reduce((most, value, i) => Math.max(most, Math.abs(value - rest[i])), 0);
	expect(shift).toBeGreaterThan(0.01);
	expect(shift).toBeLessThan(limit);
	let frames = 0;
	while (frames < MAX_SETTLING && sim.step(FRAME, calm)) frames++;
	expect(frames).toBeLessThan(MAX_SETTLING);
}

test('plants sway within bounds and settle, and the overlay reuses and releases its buffers', () => {
	const { scene, flora } = buildStreet();
	const { hanging, deck, tree, pioneers } = flora.plan;
	const strands = new XpbdCpuSolver(hanging);
	const longest = Math.max(...hanging.meta.filter((_, i) => i % 16 === 3));
	checkSway(strands, strands.positions, longest * 2);
	const elastic = [new ElasticWindSim(deck.bodies), new TreeMotionSim(tree)];
	for (const sim of [...elastic, new PioneerWindSim(pioneers)]) checkSway(sim, sim.motion, 3);

	// The renderer stays uninitialized: planting only asks it for its backend.
	const renderer = new WebGPURenderer({ canvas: {} as HTMLCanvasElement });
	const overlay = new FloraOverlay({ shadowReceiver: new ShadowReceiver() });
	const stage = new Scene();
	overlay.sync(renderer, stage, scene);
	const meshes: Mesh[] = [];
	stage.traverse((node) => void (node instanceof Mesh && meshes.push(node)));
	const planted = new Map(meshes.map((mesh) => [mesh.name, mesh.geometry]));
	// Every structural upload exchanges the geometry of its draw.
	const uploads = () =>
		meshes.filter(({ name, geometry }) => planted.get(name) !== geometry).map(({ name }) => name);
	flora.setValues({ dayOfYear: 300, years: 8 });
	overlay.sync(renderer, stage, scene);
	expect(uploads()).toEqual([]);
	flora.setValues({ pioneers: 0.3 });
	overlay.sync(renderer, stage, scene);
	expect(uploads().sort()).toEqual(['flora-lichens', 'flora-mosses', 'flora-tufts']);

	const releases: string[] = [];
	for (const { name, geometry } of meshes)
		geometry.addEventListener('dispose', () => releases.push(name));
	overlay.dispose();
	overlay.dispose();
	expect(releases.sort()).toEqual(meshes.map(({ name }) => name).sort());
	expect(stage.children).toHaveLength(0);
});
