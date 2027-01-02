/**
 * Grid Picking · From a mouse pointer to the address of a cell, with three.js and one Grid query.
 *
 * - Move the pointer: a Raycaster finds the ground point, `grid.cellAt(x, z)` names its cell.
 * - Click to pin a cell, click it again to release it. Orange marks the cell, pale its neighbors.
 * - Keys are stable addresses. They do not change when another district is edited.
 */
import { Grid, Terrain } from 'city-core';
import { createCityTemplate } from 'city-template';
import * as THREE from 'three/webgpu';

const template = await createCityTemplate({
	seed: 11,
	title: 'Grid Picking',
	camera: { position: [0, 140, 104], target: [0, 0, 3], far: 900 },
	stage: { fog: false }
});
const { scene, renderer, camera, gui } = template;

const grid = new Grid({
	name: 'city',
	pattern: 'polygons',
	cellSize: 20,
	region: [
		[-72, -52],
		[72, -52],
		[72, 52],
		[-72, 52]
	],
	adapt: { terrain: 'height' }
});
grid.add(
	new Grid({
		name: 'harbor',
		pattern: 'bands',
		cellSize: 15,
		region: [
			[8, -52],
			[72, -52],
			[72, 52],
			[-12, 52]
		]
	})
);
scene.add(new Terrain({ name: 'sheet', size: 170, spacing: 5 }), grid);
renderer.terrainStyle.contours = 0;

const readout = { key: '', district: '', area: 0, neighbors: 0, pointer: '' };
let pinned: string | undefined;

/** One flat mesh per marked cell. They lie just above the ground to avoid flicker. */
const marks = new THREE.Group();
renderer.threeScene.add(marks);
const dot = new THREE.Mesh(
	new THREE.SphereGeometry(0.9, 20, 12),
	new THREE.MeshBasicNodeMaterial({ color: 0x1d2a33 })
);
renderer.threeScene.add(dot);

/** Ground outline of a cell. Shapes live in XY, so z enters as -y and turns back with the mesh. */
function cellShape(key: string): THREE.Shape {
	return new THREE.Shape(grid.cell(key).ring.map(({ x, z }) => new THREE.Vector2(x, -z)));
}

function mark(key: string, color: number, opacity: number): void {
	const geometry = new THREE.ShapeGeometry(cellShape(key)).rotateX(-Math.PI / 2);
	const material = new THREE.MeshBasicNodeMaterial({ color, opacity, transparent: true });
	const mesh = new THREE.Mesh(geometry, material);
	mesh.position.y = 0.15;
	marks.add(mesh);
}

function clearMarks(): void {
	for (const mesh of [...marks.children] as THREE.Mesh[]) {
		mesh.geometry.dispose();
		(mesh.material as THREE.Material).dispose();
		mesh.removeFromParent();
	}
}

/** Shows one cell in scene and panel, or clears both outside the grid. */
function select(key: string | undefined): void {
	if (key === readout.key) return;
	clearMarks();
	Object.assign(readout, { key: key ?? '', district: '', area: 0, neighbors: 0 });
	if (!key) return;
	const { district, neighbors } = grid.cell(key);
	readout.district = grid.mesh.districtKeys[district];
	readout.area = Math.round(Math.abs(THREE.ShapeUtils.area(cellShape(key).getPoints())));
	readout.neighbors = neighbors.length;
	mark(key, 0xe4572e, 0.85);
	for (const neighbor of neighbors) mark(neighbor, 0xf3b58c, 0.6);
}

const raycaster = new THREE.Raycaster();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0));
const hit = new THREE.Vector3();
const down = new THREE.Vector2();

/** Cell under the pointer. The dot marks the exact ground point of the query. */
function pick({ clientX, clientY }: PointerEvent): string | undefined {
	const { left, top, width, height } = renderer.domElement.getBoundingClientRect();
	const x = ((clientX - left) / width) * 2 - 1;
	const y = 1 - ((clientY - top) / height) * 2;
	raycaster.setFromCamera(new THREE.Vector2(x, y), camera);
	if (!raycaster.ray.intersectPlane(ground, hit)) return undefined;
	dot.position.copy(hit);
	readout.pointer = `${hit.x.toFixed(1)}, ${hit.z.toFixed(1)}`;
	return grid.cellAt(hit.x, hit.z);
}

function onMove(event: PointerEvent): void {
	const key = pick(event);
	if (!pinned) select(key);
}
function onClick(event: PointerEvent): void {
	if (Math.hypot(event.x - down.x, event.y - down.y) > 4) return; // OrbitControls drag
	const key = pick(event);
	pinned = key === pinned ? undefined : key;
	select(key);
}
/** Draws another layout. Keys of the old one are gone, so the query starts again. */
function reroll(): void {
	pinned = undefined;
	select(undefined);
	scene.reroll();
	select(grid.cellAt(hit.x, hit.z));
}
renderer.domElement.addEventListener('pointermove', onMove);
renderer.domElement.addEventListener('pointerdown', ({ x, y }) => down.set(x, y));
renderer.domElement.addEventListener('click', onClick);

for (const key of ['key', 'district', 'pointer'] as const) {
	gui.add(readout, key).disable().listen();
}
gui.add(readout, 'area').name('area (m²)').disable().listen();
gui.add(readout, 'neighbors').disable().listen();
gui.add({ reroll }, 'reroll');
dot.position.copy(hit.set(-14, 0, 8));
select(grid.cellAt(hit.x, hit.z));

function dispose(): Promise<void> {
	clearMarks();
	dot.removeFromParent();
	dot.geometry.dispose();
	dot.material.dispose();
	return template.dispose();
}

export { dispose };
