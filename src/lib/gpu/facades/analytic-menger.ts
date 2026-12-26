/** Menger relief: three sponge levels on the storey grid, cut off at the relief depth. */

import { Fn, vec3 } from 'three/tsl';
import type { AnalyticInputs, FaceRecord, Pair, Scalar, Vector } from './analytic-inputs.ts';
import {
	type CellPoint,
	faceExit,
	type ReliefProgram,
	roundedBox,
	smoothMax
} from './analytic-relief.ts';

/** Depth tolerance in meters of a hit on the floor of a coffer. */
const COFFER_FLOOR = 0.02;
/** Distance in meters by which jambs still belong to the opening in front of them. */
const JAMB = 0.1;

/** Creates the program that marches the sponge behind the entered face. */
export function createMengerRelief(inputs: AnalyticInputs): ReliefProgram {
	const frame = inputs.chart();
	const { grid, opening, bounds } = frame.record;
	const relief = Fn(
		([point, ...values]: [Vector, ...FaceRecord[keyof FaceRecord][]]) =>
			spongeDistance(inputs, { grid: values[0], opening: values[1], bounds: values[2] }, point),
		{
			name: 'analyticMenger',
			type: 'float',
			inputs: [
				{ name: 'point', type: 'vec3' },
				{ name: 'grid', type: 'vec4' },
				{ name: 'opening', type: 'vec4' },
				{ name: 'bounds', type: 'vec4' }
			]
		}
	);
	return {
		frame,
		distance: (point) => relief(point, grid, opening, bounds) as Scalar,
		back: opening.z,
		exit: (direction) => faceExit(frame, direction),
		locate: (hit) => ({ chart: frame, hit, cell: spongeCell(inputs, frame.record, hit.point) })
	};
}

/**
 * Level one is a portal of one cell in every third column and row. Level two bores each cell along
 * all three axes, so that deep windows meet in galleries. Level three only coffers the surface.
 */
function spongeDistance(
	{ rounding, slabs, form }: AnalyticInputs,
	{ grid, opening, bounds }: FaceRecord,
	point: Vector
): Scalar {
	const reach = grid.xy.mul(grid.zw).mul(0.5).toVar();
	const lattice = point.xy.add(reach).toVar();
	// Cell units keep one period in registers instead of one per level.
	const cell = vec3(grid.xy, opening.w) as Vector;
	const cells = vec3(lattice, point.z).div(cell).toVar();
	const portal = offset(cells.xy.div(3)).abs().mul(3).mul(grid.xy).sub(opening.xy);
	const bore = offset(cells).abs().sub(form.x).mul(cell).toVar();
	const coffer = offset(cells.xy.mul(3))
		.abs()
		.sub(1 / 6)
		.mul(grid.xy)
		.div(3);
	const tunnels = bore.x.max(bore.y).min(bore.x.min(bore.y).max(bore.z));
	const grooves = coffer.x.max(coffer.y).max(point.z.sub(form.y));
	const margin = point.xy.abs().sub(reach);
	const hole = portal.x.max(portal.y).min(tunnels).min(grooves).max(margin.x.max(margin.y));
	const recess = smoothMax(hole, point.z.sub(opening.z), slabs.w);
	const upper = point.y.sub(bounds.y).max(point.y.negate().sub(bounds.z));
	const planes = vec3(point.x.abs().sub(bounds.x), upper, point.z.negate());
	return smoothMax(roundedBox(planes, rounding.x), recess.negate(), rounding.y);
}

/** Largest opening around a point: portal, then coffer on the shallow surface, then window. */
function spongeCell(
	{ form }: AnalyticInputs,
	{ grid, opening }: FaceRecord,
	point: Vector
): CellPoint {
	const lattice = point.xy.add(grid.xy.mul(grid.zw).mul(0.5)).toVar();
	const cells = lattice.div(grid.xy).toVar();
	const portal = offset(cells.div(3)).mul(3).mul(grid.xy).toVar();
	const bore = offset(cells).mul(grid.xy).toVar();
	const window = grid.xy.mul(form.x).toVar();
	const isPortal = isWithin(portal, opening.xy).toVar();
	const isCoffer = isWithin(bore, window)
		.not()
		.and(point.z.lessThan(form.y.add(COFFER_FLOOR)));
	const at = isCoffer.select(offset(cells.mul(3)).mul(grid.xy).div(3), bore);
	const half = isCoffer.select(grid.xy.div(18), window);
	return {
		at: isPortal.select(portal, at).toVar(),
		half: isPortal.select(opening.xy, half).toVar(),
		address: cells.floor(),
		height: lattice.y
	};
}

function isWithin(at: Pair, half: Pair) {
	const reach = at.abs().sub(half);
	return reach.x.max(reach.y).lessThan(JAMB);
}

/** Offset from the center of the unit cell around a point. */
function offset<Point extends Pair | Vector>(point: Point): Point {
	return (point as Vector).fract().sub(0.5) as unknown as Point;
}
