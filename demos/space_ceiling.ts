/**
 * Space Ceiling · Two zones with different lattices share a seam and one height limit.
 *
 * - Drag the three points. The surface previews at once, the cells follow on release.
 * - Teal faces are portals: every cell on the seam meets its exact twin in the other zone.
 * - `Section` cuts the volume along x or y. Both planes are live uniforms (A8).
 */
import { type CeilingPoint, Grid, type Ring, Space } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	seed: 42,
	title: 'Space Ceiling',
	camera: { position: [76, 62, 92], target: [0, 11, 0] },
	stage: { fog: false },
	ground: true
});

const extent = 36;
/** Half of the square plot between two x coordinates, in meters. */
function half(west: number, east: number): Ring {
	return [
		[west, -extent],
		[east, -extent],
		[east, extent],
		[west, extent]
	];
}
const grid = new Grid({ name: 'city', region: half(-extent, extent) });
grid.add(
	new Grid({ name: 'west', region: half(-extent, 0), cellSize: 9 }),
	new Grid({ name: 'east', region: half(0, extent), cellSize: 12 })
);

// Zones find their Grid district by name. The ceiling belongs to the root and covers both.
const space = new Space({ name: 'districts', height: 44, floorHeight: 4 });
space.add(
	new Space({ name: 'west', pattern: 'voronoi3d', cellSize: 10 }),
	new Space({ name: 'east', pattern: 'bcc', cellSize: 10 })
);

/** Ceiling heights in meters of world Y: at three fixed sites and far away from them. */
const heights = { west: 36, seam: 27, east: 24, base: 13 };
function ceiling() {
	const points: CeilingPoint[] = [
		[-24, heights.west, -12],
		[0, heights.seam, 12],
		[23, heights.east, -10]
	];
	return { base: heights.base, points };
}
space.setValues({ ceiling: ceiling() });
scene.add(grid, space);

const style = renderer.spaceStyle;
style.ceilingContours = true;

/** Shows the edited surface without touching Space. */
function preview(): void {
	style.ceilingPreview = { space, ceiling: ceiling() };
}
/** Keeps the cells below the new ceiling and returns to the confirmed surface. */
function commit(): void {
	space.setValues({ ceiling: ceiling() });
	style.ceilingPreview = null;
}
const points = gui.addFolder('Ceiling heights (m)');
for (const key of ['west', 'seam', 'east', 'base'] as const) {
	points.add(heights, key, 4, 44, 0.5).onChange(preview).onFinishChange(commit);
}

const section = gui.addFolder('Section');
/** Adds a switch and a slider. A disabled plane keeps its position. */
function addCut(key: 'sectionX' | 'sectionY', min: number, max: number, at: number): void {
	const plane = { cut: false, at };
	const apply = () => {
		style[key] = plane.cut ? plane.at : null;
	};
	const axis = key.slice(-1).toLowerCase();
	section.add(plane, 'cut').name(`cut ${axis}`).onChange(apply);
	section.add(plane, 'at', min, max, 0.5).name(`${axis} (m)`).onChange(apply);
}
addCut('sectionX', -extent, extent, 4);
addCut('sectionY', 2, 44, 14);

const view = gui.addFolder('View');
view.add(style, 'seamPortals').name('seam portals');
view.add(style, 'volumes');
view.add(style, 'lattice');
view.add(style, 'ceilingContours').name('ceiling');
view.add(style, 'opacity', 0, 1, 0.05);

const counts = {
	get cells() {
		return space.complex.cellKeys.length;
	},
	get seamPortals() {
		return space.complex.seamTwinCount;
	}
};
const readout = gui.addFolder('Cells');
readout.add(counts, 'cells').disable().listen();
readout.add(counts, 'seamPortals').name('seam portals').disable().listen();
readout
	.add({ seed: scene.seed }, 'seed', 0, 999, 1)
	.onFinishChange((seed: number) => scene.setValues({ seed }));

export { dispose };
