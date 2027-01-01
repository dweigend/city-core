/** Shared fixtures and invariant helpers for tests/flora.test.ts. */

import { expect } from 'bun:test';
import { type BufferGeometry, Triangle, Vector3 } from 'three/webgpu';
import {
	CityScene,
	type ElasticWindSim,
	Envelope,
	Flora,
	type FloraOptions,
	type FloraPlan,
	grammars,
	windField
} from '#lib';
import { arrangeWalls, atlasPoint, paintAtlas } from '#lib/gpu/flora/layers/water/wall-atlas.ts';
import { sampleField } from '#lib/sim/flora/contracts/surface-field.ts';
import { tier } from './brutalist-audit.ts';

const { recipes, eco, historic } = grammars;
const FRAME = 1 / 60;
const MAX_SETTLING = 3600;

/** Stepped recipe house, attached historic house and a terraced eco house. */
export function buildStreet(options: FloraOptions = {}) {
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
export function changedLayers(before: FloraPlan, after: FloraPlan): string[] {
	const { stats: _s, structuralKey: _k, revisions: _r, ...layers } = before;
	return Object.entries(layers).flatMap(([n, l]) => (l === Reflect.get(after, n) ? [] : n));
}

/** Triangles of a crown that face the middle of their own foliage pad. */
export function inwardTriangles(geometry: BufferGeometry): number {
	const pos = geometry.getAttribute('position');
	const idx = Array.from(geometry.getIndex()?.array ?? []);
	const at = (v: number) => new Vector3().fromBufferAttribute(pos, v);
	const padSize = new Set(idx.slice(0, 45)).size;
	return idx.filter((v, i) => {
		if (i % 3 !== 0) return false;
		const first = Math.floor(v / padSize) * padSize;
		const mid = new Vector3();
		for (let k = 0; k < padSize; k++) mid.addScaledVector(at(first + k), 1 / padSize);
		const tri = new Triangle(at(v), at(idx[i + 1]), at(idx[i + 2]));
		return tri.getNormal(new Vector3()).dot(tri.getMidpoint(new Vector3()).sub(mid)) <= 0;
	}).length;
}

/** Expects every climber cluster to face away from its wall and to match its host species. */
export function checkClimberBlossoms({ climbing, blossoms }: FloraPlan): void {
	const { count, clusters } = blossoms.climbing;
	expect(count).toBeGreaterThan(50);
	for (let i = 0; i < count; i++) {
		const [host, , heading, , species] = clusters.subarray(i * 12, i * 12 + 5);
		const [nx, , nz] = climbing.meta.subarray(host * 12, host * 12 + 3);
		expect(Math.cos(heading) * nx + Math.sin(heading) * nz).toBeGreaterThan(0);
		expect(species).toBe(climbing.species[host]);
	}
}

/** Expects the eco house water station in front of its facade steps. */
export function checkWaterStation({ hardware }: FloraPlan, terrace: Envelope): void {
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

/** Expects a visible, bounded sway in a storm, then rest without uploads once wind stops. */
export function checkSway(
	sim: Pick<ElasticWindSim, 'step'>,
	values: Float32Array,
	limit: number
): void {
	const [storm, calm] = [1.5, 0].map((strength) => windField({ strength }));
	const rest = values.slice();
	for (let frame = 0; frame < 60; frame++) expect(sim.step(FRAME, storm)).toBe(true);
	expect(values.every(Number.isFinite)).toBe(true);
	const shift = values.reduce((m, v, i) => Math.max(m, Math.abs(v - rest[i])), 0);
	expect(shift).toBeGreaterThan(0.01);
	expect(shift).toBeLessThan(limit);
	let frames = 0;
	while (frames < MAX_SETTLING && sim.step(FRAME, calm)) frames++;
	expect(frames).toBeLessThan(MAX_SETTLING);
}

/** Expects a 130 m wide hall to pack without overflow and sample exact cell centers. */
export function checkWideHallAtlas(): void {
	const scene = new CityScene({ seed: 3 });
	const flora = new Flora();
	scene.add(new Envelope({ name: 'hall', volume: { width: 130, depth: 8, height: 4 } }), flora);
	const atlas = arrangeWalls(flora.plan.surfaces.walls, flora.plan.hydrology);
	expect(atlas.width).toBeGreaterThanOrEqual(1024);
	paintAtlas(atlas).dispose();
	for (const tile of atlas.tiles) {
		const [u0, v0] = atlasPoint(atlas, tile, 0, 0);
		const [u1, v1] = atlasPoint(atlas, tile, tile.wall.width, tile.wall.height);
		expect(u0 >= 0 && v0 >= 0 && u1 <= 1 && v1 <= 1).toBe(true);
		const f = tile.water.moisture;
		expect(sampleField(f, (0.5 / f.cols) * f.width, (0.5 / f.rows) * f.height)).toBeCloseTo(
			f.data[0],
			6
		);
	}
}

/** World roots of all grasses on decks and free ground. */
export function tussockRoots({ deck }: FloraPlan): [number, number, number][] {
	return Array.from({ length: deck.tussockCount }, (_, i) => {
		const [x, y, z] = deck.tussocks.subarray(i * 8, i * 8 + 3);
		return [x, y, z];
	});
}

/** Share of the walls of an algae facade that plants treat as windows or doors. */
export function algaeOpeningShare(): number {
	const volume = { width: 12, depth: 9, height: 10.8 };
	const flora = new Flora();
	new CityScene({ seed: 7 }).add(new Envelope({ volume, ...eco.resolve('algae-lens') }), flora);
	const { walls } = flora.plan.surfaces;
	const open = walls.flatMap(({ openings }) => openings);
	const area = open.reduce((sum, { u0, u1, v0, v1 }) => sum + (u1 - u0) * (v1 - v0), 0);
	return area / walls.reduce((sum, { width, height }) => sum + width * height, 0);
}
