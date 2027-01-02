/**
 * Height Zoning · One ceiling point over a flat quarter decides where towers and new styles grow.
 *
 * - Raise `height`: Space lifts the roof limit, City adds stories, Buildings changes the style.
 * - Houses below `ecoFrom` stories stay Historic, taller ones follow the Eco rule.
 * - Move the point with `x` and `z`, and the cluster of towers moves with it.
 */
import { Buildings, City, Grid, grammars, Paths, Space, Terrain } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	seed: 7,
	title: 'Height Zoning',
	camera: { position: [84, 66, 102], target: [0, 10, 0], far: 900 },
	stage: { fog: false }
});

const grid = new Grid({
	name: 'quarter',
	pattern: 'quad',
	cellSize: 44,
	region: [
		[-54, -54],
		[54, -54],
		[54, 54],
		[-54, 54]
	]
});

/** Ceiling away from the point, in meters. It leaves room for four stories. */
const base = 14;
const zone = { height: 52, x: 0, z: 0, ecoFrom: 8 };
const space = new Space({ height: 80, floorHeight: 3.2 });

// Every house wants 14 stories. Only the ceiling keeps it lower.
const city = new City({ massing: { minFloors: 14, maxFloors: 14 } });
const buildings = new Buildings({ name: 'houses' });

/** Writes the single ceiling point. The blocks below it receive a new roof limit. */
function applyCeiling(): void {
	const { x, height, z } = zone;
	space.setValues({ ceiling: { base, points: [[x, height, z]] } });
}

/** The first matching style wins. All other houses use the default design. */
function applyStyles(): void {
	buildings.setValues({
		...grammars.historic.resolve('berliner-gruenderzeit'),
		styles: [{ match: { minFloors: zone.ecoFrom }, ...grammars.eco.resolve('bamboo-arch') }]
	});
}

applyCeiling();
applyStyles();
const sheet = new Terrain({ name: 'sheet', size: 140, spacing: 5 });
scene.add(sheet, grid, space, new Paths({ laneWidth: 4, maxWidth: 9 }), city, buildings);
renderer.gridStyle.visible = false;
renderer.terrainStyle.contours = 0;

renderer.spaceStyle.visible = false;
renderer.spaceStyle.lattice = false;
renderer.spaceStyle.volumes = false;

const zoning = gui.addFolder('Ceiling point');
zoning.add(zone, 'height', base, 80, 1).name('height (m)').onFinishChange(applyCeiling);
zoning.add(zone, 'x', -45, 45, 1).name('x (m)').onFinishChange(applyCeiling);
zoning.add(zone, 'z', -45, 45, 1).name('z (m)').onFinishChange(applyCeiling);
zoning.add(zone, 'ecoFrom', 4, 15, 1).name('Eco from stories').onFinishChange(applyStyles);

/** Houses drawn in one facade grammar. */
function countStyle(facade: string): number {
	return buildings.envelopes.filter((house) => house.facade === facade).length;
}

const mix = {
	get historic() {
		return countStyle('historic');
	},
	get eco() {
		return countStyle('eco');
	},
	get tallest() {
		return Math.max(0, ...city.snapshot.units.map((unit) => unit.floors));
	}
};
const result = gui.addFolder('Style mix');
result.add(mix, 'historic').disable().listen();
result.add(mix, 'eco').disable().listen();
result.add(mix, 'tallest').name('tallest (stories)').disable().listen();

const view = gui.addFolder('View');
// The contour surface is the ceiling itself. Space cells stay hidden.
view
	.add({ ceiling: false }, 'ceiling')
	.name('show ceiling')
	.onChange((shown: boolean) => {
		renderer.spaceStyle.visible = shown;
		renderer.spaceStyle.ceilingContours = shown;
	});
view
	.add({ seed: scene.seed }, 'seed', 0, 99, 1)
	.onFinishChange((seed: number) => scene.setValues({ seed }));

export { dispose };
