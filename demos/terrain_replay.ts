/**
 * River Replay · JSON holds the inputs, the clock holds the time. Together they restore a river.
 *
 * - `tick` lets the bend migrate by 120 steps. The marker on the bank can lose or change its cell.
 * - `restore` loads the saved JSON. The river is back in its first bed, at step zero (A3).
 * - `replay` runs the same number of steps and arrives at exactly the same landscape.
 */
import { CityScene, Grid, Terrain } from 'city-core';
import { createCityTemplate } from 'city-template';
import { Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';

const template = await createCityTemplate({
	seed: 5,
	title: 'River Replay',
	camera: { position: [60, 150, 165], target: [0, 4, 10], far: 1200 },
	stage: { fog: false }
});
const { scene, renderer, gui } = template;

// The pinned seed keeps this river under every scene seed.
let river = new Terrain({
	name: 'river',
	seed: 42,
	size: 220,
	spacing: 2.5,
	relief: 18,
	runoff: 0.7,
	riverPattern: 'bend',
	sinuosity: 0.8,
	mobility: 0.9
});
let grid = new Grid({
	name: 'fields',
	pattern: 'quad',
	cellSize: 16,
	region: [
		[-90, -90],
		[90, -90],
		[90, 90],
		[-90, 90]
	],
	adapt: { terrain: 'height', shore: 'clip' }
});
scene.add(river, grid);
renderer.terrainStyle.contours = 0.3;

/** A fixed world position in meters near the bank. */
const probe = { x: -30, z: 0 };
const marker = new Mesh(new SphereGeometry(2.4, 24, 16), new MeshBasicNodeMaterial());
renderer.threeScene.add(marker);

/** Address of the cell below the marker, or `under water` where `clip` removed it. */
function readCell(of: Grid): string {
	return of.cellAt(probe.x, probe.z) ?? 'under water';
}

/** Compact fingerprint of everything that depends on river and time. */
function fingerprint(ground: Terrain, mesh: Grid['mesh']): string {
	const { x, z } = probe;
	return JSON.stringify([ground.heightAt(x, z), mesh.cellKeys, Array.from(mesh.position)]);
}

const stepsPerTick = 120;
const saved = JSON.stringify(scene);
let goal = { steps: 0, result: '' };
const state = { step: 0, cell: '', check: '', tick, restore, replay };

function refresh(check: string): void {
	const cell = readCell(grid);
	Object.assign(state, { step: scene.step, cell, check });
	marker.position.set(probe.x, river.heightAt(probe.x, probe.z) + 3, probe.z);
	marker.material.color.set(cell === 'under water' ? 0x1f6fb2 : 0xd8502e);
}

/** Advances the clock and remembers the landscape as the goal of the next replay. */
function tick(): void {
	scene.tick(stepsPerTick);
	goal = { steps: scene.step, result: fingerprint(river, grid.mesh) };
	refresh('migrated, now press restore');
}

/** Applies the saved inputs. They carry no step, so the clock starts again at zero. */
function restore(): void {
	const copy = CityScene.fromJSON(JSON.parse(saved));
	const [first, second] = copy.children;
	if (!(first instanceof Terrain) || !(second instanceof Grid)) return;
	copy.remove(first, second);
	scene.reset().remove(river, grid).add(first, second);
	[river, grid] = [first, second];
	refresh(goal.steps ? `loaded, now replay ${goal.steps} steps` : 'loaded');
}

/** Replays the remembered steps on the current nodes and compares both landscapes. */
function replay(): void {
	scene.reset();
	if (goal.steps) scene.tick(goal.steps);
	const same = fingerprint(river, grid.mesh) === goal.result;
	refresh(same ? 'identical to the first run' : 'differs, press tick first');
}

gui.add(state, 'tick').name(`1 · tick ${stepsPerTick} steps`);
gui.add(state, 'restore').name('2 · restore from JSON');
gui.add(state, 'replay').name('3 · replay the steps');
const readout = gui.addFolder('Result');
readout.add(state, 'check').disable().listen();
readout.add(state, 'step').disable().listen();
readout.add(state, 'cell').name('cell at marker').disable().listen();
const view = gui.addFolder('View');
view.add(renderer.terrainStyle, 'contours', 0, 1, 0.05);
view.add(renderer.gridStyle, 'visible').name('grid');
refresh('press tick');

function dispose(): Promise<void> {
	marker.removeFromParent();
	marker.geometry.dispose();
	marker.material.dispose();
	return template.dispose();
}

export { dispose };
