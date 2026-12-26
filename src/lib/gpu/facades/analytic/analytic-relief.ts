/** Contract of one analytic relief program, and the distance primitives that the fields share. */

import { Fn, vec3 } from 'three/tsl';
import type {
	AnalyticInputs,
	FaceChart,
	FaceRecord,
	Pair,
	RayFrame,
	Scalar,
	Vector
} from './analytic-inputs.ts';

/** Distance in meters at a point of the ray frame: positive in air, negative in concrete. */
export type ReliefField = (point: Vector) => Scalar;

/** Surface found behind one pixel, in the axes of its frame. */
export interface ReliefHit {
	readonly point: Vector;
	/** Unit normal in along, up and outward components. */
	readonly normal: Vector;
	/** Unit ray direction and width of the pixel at the surface, in meters. */
	readonly direction: Vector;
	readonly pixel: Scalar;
}

/** Position of a wall point inside its opening cell. */
export interface CellPoint {
	/** Offset from the opening center in meters. */
	readonly at: Pair;
	/** Column and row of the cell. */
	readonly address: Pair;
	/** Half extents of the opening at the wall plane. */
	readonly half: Pair;
	/** Height above the lowest storey line of the grid. */
	readonly height: Scalar;
}

/** Hit on the chart of the wall or roof that it belongs to, ready for shading. */
export interface SurfacePlace {
	readonly chart: FaceChart;
	readonly hit: ReliefHit;
	readonly cell: CellPoint;
}

/** One relief field with the frame that its rays run in. */
export interface ReliefProgram {
	readonly frame: RayFrame;
	readonly distance: ReliefField;
	/** Largest change of `distance` per meter along a ray; absent for true distances. */
	stretch?(direction: Vector): Scalar;
	/** Depth behind which everything is concrete; absent when rays may cross the whole hull. */
	readonly back?: Scalar;
	/** Distance at which a ray from the entry point leaves the hull. */
	exit(direction: Vector): Scalar;
	/** Assigns a hit to its wall or roof. */
	locate(hit: ReliefHit): SurfacePlace;
}

/**
 * Builds a fresh program per material, because a shared `Fn` keeps the uniform names of the first
 * material that uses it.
 */
export type ReliefBuilder = (inputs: AnalyticInputs) => ReliefProgram;

/** Constructs a fresh face-local program with the same four arguments for each wall field. */
export function faceRelief(
	inputs: AnalyticInputs,
	name: string,
	distance: (inputs: AnalyticInputs, record: FaceRecord, point: Vector) => Scalar,
	cell: (inputs: AnalyticInputs, record: FaceRecord, point: Vector) => CellPoint
): ReliefProgram {
	const frame = inputs.chart();
	const { grid, opening, bounds } = frame.record;
	const relief = Fn(
		([point, ...values]: [Vector, ...FaceRecord[keyof FaceRecord][]]) =>
			distance(inputs, { grid: values[0], opening: values[1], bounds: values[2] }, point),
		{
			name,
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
		locate: (hit) => ({ chart: frame, hit, cell: cell(inputs, frame.record, hit.point) })
	};
}

/** Signed distance to the rounded shell behind a face chart. */
export function faceShell(point: Vector, bounds: FaceRecord['bounds'], radius: Scalar): Scalar {
	const upper = point.y.sub(bounds.y).max(point.y.negate().sub(bounds.z));
	const planes = vec3(point.x.abs().sub(bounds.x), upper, point.z.negate());
	return roundedBox(planes, radius);
}

/** Rounded rectangle of an opening, tapered with depth; negative inside. */
export function openingDistance(
	{ rounding }: AnalyticInputs,
	{ at, half }: Pick<CellPoint, 'at' | 'half'>,
	depth: Scalar
): Scalar {
	const reach = at.abs().sub(half).add(rounding.z).add(depth.mul(rounding.w)).toVar();
	return reach.max(0).length().add(reach.x.max(reach.y).min(0)).sub(rounding.z);
}

/** Box with rounded edges from the signed distances to its three nearest planes. */
export function roundedBox(planes: Vector, radius: Scalar): Scalar {
	const outside = planes.add(radius).toVar();
	const inner = outside.x.max(outside.y).max(outside.z).min(0);
	return outside.max(0).length().add(inner).sub(radius);
}

/** Polynomial maximum that rounds a convex edge over `width` meters. */
export function smoothMax(a: Scalar, b: Scalar, width: Scalar): Scalar {
	const overlap = width.sub(a.sub(b).abs()).max(0);
	return a.max(b).add(overlap.mul(overlap).div(width.mul(4)));
}

/** Distance along the ray to the sides, the top or the bottom of the entered face. */
function faceExit({ start, record: { bounds } }: FaceChart, direction: Vector): Scalar {
	const side = bounds.x.sub(start.x.mul(direction.x.sign()));
	const across = side.div(direction.x.abs().max(1e-5));
	const level = direction.y.greaterThan(0).select(bounds.y.sub(start.y), bounds.z.add(start.y));
	return across.min(level.div(direction.y.abs().max(1e-5)));
}
