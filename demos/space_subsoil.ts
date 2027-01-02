/**
 * Space in the Slope · The same hillside, filled by three lattices and cut open.
 *
 * - Colors tell whether a cell lies above the ground, is cut by it or is fully buried.
 * - `cut x` moves the section. `ground` puts the terrain back and hides everything below it.
 * - The marker asks `cellAt` at one fixed point: each pattern answers with another cell.
 */
import { Grid, Space, type SpacePattern, type SpaceZoneName, Terrain } from 'city-core';
import { createCityTemplate } from 'city-template';
import { Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';

const template = await createCityTemplate({
	seed: 42,
	title: 'Space in the Slope',
	camera: { position: [172, 62, 76], target: [80, 22, 15], far: 900 },
	stage: { fog: false }
});
const { scene, renderer, gui } = template;

// The pinned seed keeps the steep eastern slope in place.
const hill = new Terrain({ name: 'hill', seed: 7, size: 256, spacing: 4, relief: 70 });
const grid = new Grid({
	name: 'plot',
	cellSize: 10,
	region: [
		[50, -10],
		[110, -10],
		[110, 40],
		[50, 40]
	],
	adapt: { terrain: 'height' }
});
const space = new Space({ name: 'soil', pattern: 'voronoi3d', cellSize: 10, height: 8, depth: 8 });
scene.add(hill, grid, space);

const { spaceStyle, terrainStyle, gridStyle } = renderer;
terrainStyle.visible = false;
gridStyle.visible = false;
spaceStyle.opacity = 1;

/** Fixed query point in meters, 9 m below the slope and just in front of the first cut. */
const probe = { x: 94, y: hill.heightAt(94, 15) - 9, z: 15 };
const marker = new Mesh(
	new SphereGeometry(1, 24, 16),
	new MeshBasicNodeMaterial({ color: 0xd8302e })
);
marker.position.set(probe.x, probe.y, probe.z);
renderer.threeScene.add(marker);

/** Volume of all cells in one ground zone, in cubic meters. */
function volumeOf(zone: SpaceZoneName): number {
	const cells = space.complex.cellKeys.map((key) => space.cell(key));
	const volume = cells.reduce((sum, cell) => sum + (cell.zone === zone ? cell.volume : 0), 0);
	return Math.round(volume);
}

const state = { cutX: 94, cell: '', zone: '', walls: 0, volume: 0, above: 0, cut: 0, buried: 0 };

/** Keeps everything west of the plane. */
function applyCut(): void {
	spaceStyle.sectionX = state.cutX;
}

/** Reads the cell at the marker and the three zone volumes of the current lattice. */
function refresh(): void {
	const key = space.cellAt(probe.x, probe.y, probe.z);
	const cell = key ? space.cell(key) : undefined;
	state.cell = key ?? 'outside';
	state.zone = cell?.zone ?? '';
	state.walls = key ? space.neighbors(key).sides.length : 0;
	state.volume = Math.round(cell?.volume ?? 0);
	for (const zone of ['above', 'cut', 'buried'] as const) state[zone] = volumeOf(zone);
}

gui
	.add({ pattern: space.pattern }, 'pattern', ['stack', 'bcc', 'voronoi3d'])
	.onChange((pattern: SpacePattern) => space.setValues({ pattern }));
gui.add(state, 'cutX', 52, 110, 0.5).name('cut x (m)').onChange(applyCut);
gui
	.add({ depth: space.depth }, 'depth', 0, 24, 4)
	.name('depth (m)')
	.onFinishChange((depth: number) => space.setValues({ depth }));
gui
	.add({ seed: scene.seed }, 'seed', 0, 99, 1)
	.onFinishChange((seed: number) => scene.setValues({ seed }));

const point = gui.addFolder('Cell at the marker');
point.add(state, 'cell').disable().listen();
point.add(state, 'zone').disable().listen();
point.add(state, 'walls').name('wall neighbors').disable().listen();
point.add(state, 'volume').name('volume (m³)').disable().listen();
const zones = gui.addFolder('Zone volumes (m³)');
for (const zone of ['above', 'cut', 'buried'] as const) zones.add(state, zone).disable().listen();

const view = gui.addFolder('View');
view.add(terrainStyle, 'visible').name('ground');
view.add(spaceStyle, 'volumes');
view.add(spaceStyle, 'lattice');
view.add(spaceStyle, 'opacity', 0, 1, 0.05);

scene.addEventListener('change', refresh);
refresh();
applyCut();

function dispose(): Promise<void> {
	marker.removeFromParent();
	marker.geometry.dispose();
	marker.material.dispose();
	return template.dispose();
}

export { dispose };
