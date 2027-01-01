/** Contracts of houses without City, bare volumes in an `EnvelopeSet` and the unchanged City. */

import { expect, test } from 'bun:test';
import { InstancedMesh, PerspectiveCamera, Scene } from 'three/webgpu';
import * as core from '#lib';
import { EnvelopeOverlay } from '#lib/gpu/envelope-overlay.ts';
import { ShadowReceiver } from '#lib/gpu/shadow-receiver.ts';

const { CityScene, Envelope, EnvelopeSet, Flora, Grid, steppedVolume } = core;
/** A rectangle around the origin in the winding that `steppedVolume` has to turn. */
const footprint = [-9, 9].flatMap((x) => [-7, 7].map((z) => [x, x < 0 ? z : -z] as const));
const surfaces = { Wall: { color: 0xb5543c }, Roof: { color: 0x404040 } } as const;

test('a stepped house with surfaces and Flora needs no City, Grid or Terrain', () => {
	const volume = steppedVolume({ footprint, floors: 10, floorHeight: 3, bottomY: 2 });
	expect(volume.tiers.map(({ bottomY, topY }) => [bottomY, topY])).toEqual([
		[2, 11],
		[11, 20],
		[20, 32]
	]);
	const reach = volume.tiers.map(({ ring }) => Math.max(...ring.map(([x]) => x)));
	expect(reach[0] > reach[1] && reach[1] > reach[2]).toBe(true);
	const options = { volume, floorHeight: 3, datum: 2, roofs: true };
	const house = new Envelope({ name: 'house', ...options, surfaces });
	const scene = new CityScene({ seed: 7 }).add(house, new Flora({ name: 'green' }));
	const restored = CityScene.fromJSON(JSON.parse(JSON.stringify(scene)));
	expect(restored.toJSON()).toEqual(scene.toJSON());
	const [copy, green] = restored.children as [core.Envelope, core.Flora];
	expect([copy.volume, copy.surfaces]).toEqual([house.volume, surfaces]);
	expect(green.plan.stats.walls).toBeGreaterThanOrEqual(4);
	expect(green.plan.stats.climbers).toBeGreaterThan(0);
	expect(green.plan.stats).toEqual((scene.children[1] as core.Flora).plan.stats);

	const corner = [...footprint.slice(0, 3), [-4, 4] as const];
	for (const patch of [{ floors: 0 }, { footprint: corner }, { storeys: 3 }])
		expect(() => steppedVolume({ footprint, floors: 6, ...patch })).toThrow(RangeError);
});

test('an EnvelopeSet on a Grid draws each bare volume once and releases it', () => {
	const grid = new Grid({ cellSize: 30 });
	const placements = alternatingPlacements(grid);
	const stepped = new Envelope({
		name: 'stepped',
		volume: steppedVolume({ footprint, floors: 8 })
	});
	const box = new Envelope({ name: 'box', volume: { width: 9, height: 6, depth: 9 }, surfaces });
	const set = new EnvelopeSet({ placements }).add(stepped, box);
	const scene = new CityScene({ seed: 42 }).add(grid, set);
	const overlay = new EnvelopeOverlay({ shadowReceiver: new ShadowReceiver() });
	const stage = new Scene();
	// The camera sees all three distance tiers, which share the draw of a bare volume.
	const camera = new PerspectiveCamera(120, 1, 0.1, 1000);
	camera.position.set(0, 120, 0);
	camera.lookAt(0, 0, 0);
	const draws = () => {
		overlay.sync(stage, scene);
		overlay.track(camera);
		const meshes: InstancedMesh[] = [];
		stage.traverseVisible((node) => {
			if (node instanceof InstancedMesh && node.layers.isEnabled(0)) meshes.push(node);
		});
		return meshes;
	};
	const before = draws();
	expect(before.map(({ count }) => count)).toEqual([6, 6]);
	camera.lookAt(0, 500, 1); // Turning away culls draws but keeps every caster.
	expect([overlay.track(camera), before[0].visible]).toEqual([false, false]);
	camera.lookAt(0, 0, 0);
	let released = 0;
	for (const { geometry, material } of before)
		for (const owned of [geometry, material].flat())
			owned.addEventListener('dispose', () => released++);
	box.setValues({ surfaces: {} });
	expect(draws().every((mesh, i) => mesh === before[i])).toBe(true);
	box.setValues({ rules: { Wall: { part: 'panel' } } });
	expect(draws).toThrow(RangeError);
	overlay.dispose();
	expect([released, stage.children.length]).toEqual([4, 0]);
});

test('City keeps the buildings and ports of the W0 baseline', () => {
	const city = new core.City({
		massing: { floorHeight: 4, minFloors: 2, maxFloors: 10, setbacks: true }
	});
	const region = [-96, 96].flatMap((x) => [-80, 80].map((z) => [x, x < 0 ? -z : z] as const));
	new CityScene({ seed: 42 }).add(
		new core.Terrain({ size: 256, spacing: 4, relief: 24, sea: 3.5, runoff: 0.65 }),
		new Grid({ cellSize: 24, region, adapt: { terrain: 'height', shore: 'clip' } }),
		new core.Paths(),
		city
	);
	const { blocks, units, ports } = city.snapshot;
	expect([blocks.length, units.length, ports.length]).toEqual([26, 25, 468]);
	const keys = units.slice(0, 10).map(({ key, tiers }) => `${key}:${tiers.length}`);
	const tiers = '0/-3:2 1/-3:1 2/-3:2 3/-3:1 -4/-2:1 1/-2:1 2/-2:1 3/-2:1 -4/-1:1 1/-1:1'.split(
		' '
	);
	expect(keys).toEqual(tiers.map((unit) => `city:square/${unit.replace(':', '/0#0:')}`));
});

/** Twelve cells of the Grid, alternating between the two bare prototypes. */
function alternatingPlacements(grid: core.Grid): core.EnvelopePlacement[] {
	return grid.mesh.cellKeys.slice(0, 12).map((key, i) => {
		const { x, y, z } = grid.point(key, 0.5, 0.5);
		return { prototype: i % 2 ? 'stepped' : 'box', position: [x, y, z] };
	});
}
