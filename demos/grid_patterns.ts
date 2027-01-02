/**
 * Grid Patterns · Ten cell patterns, two districts, one shared seam without gaps.
 *
 * - Pick a `pattern` per district. The seam stays welded: each cell knows its neighbor across it.
 * - `reroll` varies seeded patterns only. A square lattice has nothing to draw lots for.
 * - `border` bends the seam, and both sides follow.
 */
import { Grid, type Ring, Terrain } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	seed: 42,
	title: 'Grid Patterns',
	camera: { position: [0, 172, 100], target: [0, 0, 3], far: 900 },
	stage: { fog: false }
});

// Grid lines are draped on a Terrain. Without relief or river it is a flat sheet.
const sheet = new Terrain({ name: 'sheet', size: 190, spacing: 5 });

const border = { x: 10 };
/** Western district up to the seam. Its middle corner moves with `border.x`, in meters. */
function westRegion(): Ring {
	return [
		[-84, -56],
		[0, -56],
		[border.x, 0],
		[0, 56],
		[-84, 56]
	];
}

// The east is the parent and fills all land that its child does not claim.
const east = new Grid({
	name: 'east',
	pattern: 'hex',
	cellSize: 12,
	region: [
		[-84, -56],
		[0, -56],
		[84, -56],
		[84, 56],
		[0, 56],
		[-84, 56]
	],
	adapt: { terrain: 'height' }
});
const west = new Grid({ name: 'west', pattern: 'voronoi', cellSize: 14, region: westRegion() });
east.add(west);
scene.add(sheet, east);

const { gridStyle, terrainStyle } = renderer;
terrainStyle.contours = 0;
gridStyle.interiorOpacity = 0.75;

const patterns: readonly Grid['pattern'][] = [
	'square',
	'cartesian',
	'bands',
	'contour',
	'triangle',
	'hex',
	'polar',
	'quad',
	'voronoi',
	'polygons'
];
/** These patterns draw their layout from the seed and take `organic`. */
const seeded: ReadonlySet<string> = new Set(['quad', 'voronoi', 'polygons']);

/** Adds the controls of one district. Options that a pattern does not know stay hidden. */
function addDistrict(grid: Grid): void {
	const state = { pattern: grid.pattern, cellSize: grid.cellSize, organic: grid.organic ?? 0.7 };
	const folder = gui.addFolder(grid.name);
	folder.add(state, 'pattern', patterns).onChange(apply);
	folder.add(state, 'cellSize', 7, 28, 1).name('cell size (m)').onChange(apply);
	const organic = folder.add(state, 'organic', 0, 1, 0.05).onChange(apply);
	const reroll = folder.add({ reroll: () => grid.reroll() }, 'reroll');
	function apply(): void {
		const { pattern, cellSize } = state;
		const isSeeded = seeded.has(pattern);
		organic.show(isSeeded);
		reroll.show(isSeeded);
		grid.setValues({ pattern, cellSize, ...(isSeeded && { organic: state.organic }) });
	}
	apply();
}
addDistrict(west);
addDistrict(east);

const counts = {
	get cells() {
		return east.mesh.cellKeys.length;
	},
	/** Half-edges whose twin belongs to the other district, counted from the west. */
	get seamEdges() {
		const { cellStart, twin, district } = east.mesh;
		const owner = Array.from(district).flatMap((index, cell) => {
			return Array<number>(cellStart[cell + 1] - cellStart[cell]).fill(index);
		});
		return twin.reduce((sum, other, side) => {
			return sum + Number(other > side && owner[other] !== owner[side]);
		}, 0);
	}
};
const shared = gui.addFolder('Shared seam');
shared
	.add(border, 'x', -40, 40, 1)
	.name('border (m)')
	.onChange(() => west.setValues({ region: westRegion() }));
shared.add(counts, 'cells').disable().listen();
shared.add(counts, 'seamEdges').name('welded edges').disable().listen();

const view = gui.addFolder('View');
view.add(gridStyle, 'seamOpacity', 0, 1, 0.05).name('seam');
view.add(gridStyle, 'interiorOpacity', 0, 1, 0.05).name('interior');

export { dispose };
