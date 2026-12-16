/** Builds the editable lab's four district layouts. The scene owns the returned Grid tree. */

import { Grid, type GridAdaptOptions, type GridOptions, type Point, type Ring } from '#lib';

/** District choices used by the editable script and the viewport panel. */
export interface DistrictSettings {
	/** District tree and boundary layout. */
	layout: 'river-nested' | 'two-districts' | 'single-district' | 'concave-polar';
	/** Primary, secondary and terrace district patterns. */
	patternA: Grid['pattern'];
	patternB: Grid['pattern'];
	patternC: Grid['pattern'];
	/** Nominal block spacing in meters. */
	cellSize: number;
	/** Shore adaptation selected by the Grid itself. */
	shore: NonNullable<GridAdaptOptions['shore']>;
}

const extent = 120;
const depth = 100;
const seam: Ring = [
	[-120, 21],
	[-85, 8],
	[-54, -13],
	[-14, -16],
	[49, -5],
	[86, -15],
	[120, -38]
];
const ridge: Ring = [
	[-77, -100],
	[-49, -62],
	[-43, -37]
];
const market: Ring = [
	[-120, 70],
	[-71, 48],
	[-12, 39],
	[48, 52],
	[81, 50],
	[120, 30]
];

/** Creates one active Grid, with distances in world meters and stable district names. */
export function cityDistricts(settings: DistrictSettings): Grid {
	const { layout, patternA, cellSize, shore } = settings;
	const single = layout === 'single-district';
	const grid = new Grid({
		name: 'city',
		region: rectangle(-extent, extent),
		adapt: { shore, terrain: 'height' },
		...(single && patternOptions(patternA, cellSize, [0, 0]))
	});
	if (layout === 'river-nested') addRiverDistricts(grid, settings);
	else if (!single) addBanks(grid, settings);
	return grid;
}

function rectangle(left: number, right: number, near = -depth, far = depth): Ring {
	return [
		[left, near],
		[right, near],
		[right, far],
		[left, far]
	];
}

function patternOptions(pattern: Grid['pattern'], cellSize: number, origin: Point): GridOptions {
	if (pattern === 'polar')
		return { pattern, origin, sectors: 10, cellSize: Math.max(14, 0.65 * cellSize) };
	if (pattern === 'cartesian') return { pattern, cellSize, cellDepth: 0.75 * cellSize };
	return { pattern, cellSize };
}

function addRiverDistricts(grid: Grid, settings: DistrictSettings): void {
	const { patternA, patternB, patternC, cellSize } = settings;
	const top: Point = [-extent, -depth];
	const right: Point = [extent, -depth];
	const bottom: Ring = [
		[extent, depth],
		[-extent, depth]
	];
	const north = new Grid({ name: 'north', region: [top, right, ...seam.slice().reverse()] });
	const south = new Grid({ name: 'south', region: [...seam, ...bottom] });
	const district = (name: string, pattern: Grid['pattern'], origin: Point, region: Ring) =>
		new Grid({ name, region, ...patternOptions(pattern, cellSize, origin) });
	const west: Ring = [top, ...ridge, ...seam.slice(0, 3).reverse()];
	const east: Ring = [...ridge.slice().reverse(), right, ...seam.slice(2).reverse()];
	north.add(
		district('ridge', patternA, [-90, -50], west),
		district('terrace', patternC, [42, -50], east)
	);
	south.add(
		district('market', patternB, [0, 20], [...seam, ...market.slice().reverse()]),
		district('harbor', patternC, [0, 76], [...market, ...bottom])
	);
	grid.add(north, south);
}

function addBanks(grid: Grid, settings: DistrictSettings): void {
	const { cellSize, patternA, patternB, layout } = settings;
	const concave = layout === 'concave-polar';
	const west: GridOptions = concave
		? { pattern: 'polygons', polygons: parcels }
		: patternOptions(patternA, cellSize, [-60, 0]);
	if (concave)
		grid.add(
			new Grid({
				name: 'south',
				region: rectangle(-extent, 0, 55),
				...patternOptions(patternA, cellSize, [-60, 77])
			})
		);
	grid.add(
		new Grid({
			name: 'west',
			region: rectangle(-extent, 0, -depth, concave ? 55 : depth),
			...west
		}),
		new Grid({
			name: 'east',
			region: rectangle(0, extent),
			...patternOptions(concave ? 'polar' : patternB, cellSize, [60, 0])
		})
	);
}

const parcels: Ring[] = [
	[
		[-120, -100],
		[0, -100],
		[0, -60],
		[-65, -60],
		[-65, -20],
		[-120, -20]
	],
	rectangle(-65, 0, -60, -20),
	[
		[-120, -20],
		[0, -20],
		[0, 55],
		[-35, 55],
		[-35, 15],
		[-85, 15],
		[-85, 55],
		[-120, 55]
	],
	rectangle(-85, -35, 15, 55)
];
