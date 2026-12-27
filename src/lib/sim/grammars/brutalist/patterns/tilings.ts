/** Lays periodic tiles on the bay and storey lattice: Cairo pentagons, girih stars, hexagons and weave. */

import { Vector2 } from 'three/src/math/Vector2.js';
import { insetToShare, type ModulePlan, type ModuleSize, repeatModules } from './module-lattice.ts';
import type { ModularPattern } from './pattern-types.ts';

/** Half length of the ridge between the two pentagon corners inside a lattice cell. */
const CAIRO_RIDGE = 0.21;
/** Girih modules per bay and storey, so that stars and crosses stay as large as other tiles. */
const GIRIH_SCALE = 1.5;
/** Half side of the two squares that form a star with its tips at the module border. */
const STAR = Math.SQRT1_2 / 2;
const NOTCH = STAR * (Math.SQRT2 - 1);
/** Splay of the cross arms, so that opposite ones have no collinear edges. */
const SPLAY = 0.008;
const SLATS = 3;
/** Upright hexagon in units of its row pair; it meets the neighbors of its own and the next rows. */
const HEXAGON = [
	[0.5, 1 / 6],
	[0, 1 / 3],
	[-0.5, 1 / 6],
	[-0.5, -1 / 6],
	[0, -1 / 3],
	[0.5, -1 / 6]
] as const;

/** Largest height of a hexagon row pair in widths; beyond 13.07 its tips are too sharp to inset. */
const MAX_HEXAGON_ASPECT = 13;
/** Narrowest wall field in meters that holds hexagons; the row pairs multiply as it shrinks. */
const MIN_HEXAGON_FIELD = 0.2;

/** Cairo pentagons, one across every edge of the bay and storey lattice. */
export const cairo: ModularPattern = (chart, design, merge) => {
	const size = { width: design.bay * merge, height: chart.floor * design.order * merge };
	const pentagon = [
		[CAIRO_RIDGE - 0.5, 0],
		[0, -0.5],
		[0.5, -CAIRO_RIDGE],
		[0.5, CAIRO_RIDGE],
		[0, 0.5]
	].map(([x, y]) => new Vector2(x, y));
	// The ridge turns from cell to cell, so a pentagon points into every other neighbor.
	const tiles = (turn: number) =>
		[0, 1.5 * Math.PI].map((angle, i) => {
			const center = i === 0 ? new Vector2(1, 0.5) : new Vector2(0.5, 1);
			return pentagon.map((corner) =>
				corner
					.clone()
					.rotateAround(ORIGIN, angle + turn)
					.add(center)
			);
		});
	return repeatModules(chart, size, alternating([tiles(0), tiles(Math.PI)], design.solid), true);
};

/** Khatam strapwork of eight-pointed stars and pointed crosses. */
export const girih: ModularPattern = (chart, design, merge) => {
	const scale = GIRIH_SCALE * merge;
	const size = { width: design.bay * scale, height: chart.floor * design.order * scale };
	const star = fourfold([0.5, 0, STAR + SPLAY, NOTCH, STAR, STAR, NOTCH, STAR + SPLAY], 0.5);
	const arm = 0.5 - STAR;
	const cross = fourfold([0.5, 0, 0.5 - NOTCH, arm - SPLAY, arm, arm, arm - SPLAY, 0.5 - NOTCH], 1);
	const tiles = [star, cross];
	return repeatModules(chart, size, alternating([tiles, tiles], design.solid));
};

/** Basket weave: squares of parallel slots that turn from cell to cell. */
export const weave: ModularPattern = (chart, design, merge) => {
	const slats = Math.max(1, Math.round(SLATS / merge));
	const step = Math.ceil(merge / SLATS);
	const size = { width: design.bay * step, height: chart.floor * design.order * step };
	const upright = Array.from({ length: slats }, (_, i) => [
		new Vector2(i / slats, 0),
		new Vector2((i + 1) / slats, 0),
		new Vector2((i + 1) / slats, 1),
		new Vector2(i / slats, 1)
	]);
	const level = upright.map((ring) => ring.map(({ x, y }) => new Vector2(1 - y, x)));
	return repeatModules(chart, size, alternating([upright, level], design.solid), true);
};

/**
 * Honeycomb bond: two rows of upright hexagons per storey group, staggered by half a hexagon. Groups
 * that would stretch them too far hold several row pairs.
 */
export const hexagon: ModularPattern = (chart, design, merge) => {
	if (chart.right - chart.left < MIN_HEXAGON_FIELD) return [];
	const size = { width: (design.bay * merge) / 2, height: chart.floor * design.order * merge };
	const centers = [new Vector2(0.5, 0.25), new Vector2(1, 0.75)];
	const tiles = centers.map((center) => HEXAGON.map(([x, y]) => new Vector2(x, y).add(center)));
	const plan = (fitted: ModuleSize) => {
		const pairs = Math.ceil(fitted.height / fitted.width / MAX_HEXAGON_ASPECT);
		const rows = Array.from({ length: pairs }, (_, row) =>
			tiles.map((ring) => ring.map(({ x, y }) => new Vector2(x, (y + row) / pairs)))
		).flat();
		return alternating([rows, rows], design.solid)(fitted);
	};
	return repeatModules(chart, size, plan);
};

const ORIGIN = new Vector2();

/** Alternates two tile sets like a chessboard, with ribs of one metric width in both directions. */
function alternating(sets: readonly (readonly Vector2[][])[], solid: number) {
	return ({ width, height }: ModuleSize): ModulePlan => {
		const holes = sets.map((tiles) => {
			const metric = tiles.map((ring) =>
				ring.map(({ x, y }) => new Vector2(x * width, y * height))
			);
			const inset = insetToShare(metric, width * height, solid);
			return inset.map((ring) => ring.map(({ x, y }) => new Vector2(x / width, y / height)));
		});
		return ([column, row]) => holes[Math.abs((column + row) % 2)];
	};
}

/** Repeats the packed XY corners of one quarter turn around a center at (`middle`, `middle`). */
function fourfold(quarter: readonly number[], middle: number): Vector2[] {
	const center = new Vector2(middle, middle);
	return Array.from({ length: quarter.length * 2 }, (_, i) => {
		const corner = (2 * i) % quarter.length;
		const turn = Math.floor((2 * i) / quarter.length);
		const point = new Vector2(quarter[corner], quarter[corner + 1]);
		return point.rotateAround(ORIGIN, (turn * Math.PI) / 2).add(center);
	});
}
