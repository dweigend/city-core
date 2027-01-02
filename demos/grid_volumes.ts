/**
 * Grid Volumes · Three bare prototypes, placed on the cells of a Grid and drawn as instances.
 *
 * - A scene needs no City for this: the Grid gives places, an EnvelopeSet repeats the volumes.
 * - `pattern` and `cellSize` move the places. `heights` and `density` only edit the placements.
 * - Every choice hangs on the cell key, so a cell keeps its volume while its neighbors change (A6).
 */
import {
	Envelope,
	type EnvelopePlacement,
	EnvelopeSet,
	Grid,
	hashSeed,
	type Palette,
	rng
} from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, gui, dispose } = await createCityTemplate({
	seed: 7,
	title: 'Grid Volumes',
	camera: { position: [80, 72, 98], target: [0, 3, 0], far: 900 },
	stage: { background: 0xdfe6e4, fog: { near: 140, far: 420 } },
	ground: { color: 0xc9cdbd, size: 900 }
});

const grid = new Grid({
	name: 'plots',
	pattern: 'hex',
	cellSize: 15,
	region: [
		[-56, -50],
		[56, -50],
		[56, 50],
		[-56, 50]
	]
});

const limewash: Palette = { wall: { color: 0xe6d3b1 }, roof: { color: 0x7d8a6a } };
const slate: Palette = { wall: { color: 0x5f8fa8, roughness: 0.5 }, roof: { color: 0xe3d9c6 } };
const clay: Palette = { wall: { color: 0xb5543c, pattern: 'brick' }, roof: { color: 0x303840 } };

/** Each prototype is built once. All placements share its geometry. */
const set = new EnvelopeSet({ name: 'volumes' });
set.add(
	new Envelope({ name: 'block', volume: { width: 9, height: 10, depth: 9 }, surfaces: limewash }),
	new Envelope({
		name: 'drum',
		volume: { shape: 'cylinder', radius: 4.6, height: 10 },
		surfaces: slate
	}),
	new Envelope({
		name: 'prism',
		volume: { shape: 'prism', sides: 6, radius: 5, height: 10 },
		surfaces: clay
	})
);
const prototypes = ['block', 'block', 'drum', 'prism'];
scene.add(grid, set);

const state = {
	pattern: grid.pattern,
	cellSize: grid.cellSize,
	/** Spread between the lowest and the highest volume, as a fraction. */
	heights: 0.7,
	density: 0.9,
	get instances() {
		return set.placements.length;
	}
};

/** Placement of one cell, or nothing on a vacant plot. Heights are factors of 10 m. */
function placeOn(key: string): EnvelopePlacement | undefined {
	const random = rng(hashSeed(scene.seed, 'plot', key));
	const [vacancy, kind, rise, tone] = [random(), random(), random(), random()];
	if (vacancy > state.density) return undefined;
	const { x, y, z } = grid.point(key, 0.5, 0.5);
	return {
		prototype: prototypes[Math.floor(kind * prototypes.length)],
		position: [x, y, z],
		scale: [1, 1 + state.heights * (rise * 2.6 - 0.9), 1],
		tone
	};
}

/** Writes one placement per cell. The set replaces its list as a whole. */
function place(): void {
	set.setValues({ placements: grid.mesh.cellKeys.flatMap((key) => placeOn(key) ?? []) });
}

/** Lays out new cells first, then places the volumes on them. */
function layOut(): void {
	const { pattern, cellSize } = state;
	grid.setValues({ pattern, cellSize });
	place();
}

const places = gui.addFolder('Grid');
places.add(state, 'pattern', ['square', 'triangle', 'hex', 'bands', 'polar']).onChange(layOut);
places.add(state, 'cellSize', 12, 30, 1).name('cell size (m)').onChange(layOut);

const volumes = gui.addFolder('Placements');
volumes.add(state, 'heights', 0, 1, 0.05).onChange(place);
volumes.add(state, 'density', 0.1, 1, 0.05).onChange(place);
volumes.add({ seed: scene.seed }, 'seed', 0, 999, 1).onChange((seed: number) => {
	scene.setValues({ seed });
	place();
});
volumes.add(state, 'instances').disable().listen();

place();

export { dispose };
