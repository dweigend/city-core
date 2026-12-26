/** Signed relief fields of the analytic view. Each field compiles into its own material program. */

import { Fn, vec2, vec3 } from 'three/tsl';
import type { AnalyticInputs, FaceRecord, Pair, Scalar, Vector } from './analytic-inputs.ts';

/** Distance in meters at a local point: positive in air, negative in concrete. */
export type ReliefField = (point: Vector) => Scalar;

/** Field programs by the public `analyticField` name; every entry is one pipeline. */
export const ANALYTIC_FIELDS = { fillet: createFilletField } as const;

/** Relief drawn by the analytic view. */
export type AnalyticField = keyof typeof ANALYTIC_FIELDS;

/** Position of a chart point inside its cell. */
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

/** Finds the nearest opening. Clamping keeps margins and crowns solid. */
export function cellPoint(
	{ slabs }: AnalyticInputs,
	{ grid, opening }: FaceRecord,
	chart: Pair
): CellPoint {
	const shifted = chart.add(grid.xy.mul(grid.zw).mul(0.5)).toVar();
	const address = shifted.div(grid.xy).floor().clamp(vec2(0), grid.zw.sub(1)).toVar();
	const at = shifted.sub(address.add(0.5).mul(grid.xy));
	const rise = address.y.add(0.5).div(grid.w).sub(0.5);
	const half = opening.xy.mul(vec2(rise.mul(slabs.z).mul(0.4).add(1), 1));
	return { at, address, half, height: shifted.y };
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

/** Distance to the nearest storey line, in meters. */
export function storeyDistance(height: Scalar, spacing: Scalar): Scalar {
	const storey = height.div(spacing);
	return storey.sub(storey.round()).abs().mul(spacing);
}

/**
 * Rounded box minus filleted openings, crossed by set-back slab bands. The caller builds one
 * function per material, because a shared one keeps the uniform names of its first program.
 */
function createFilletField(inputs: AnalyticInputs, record: FaceRecord): ReliefField {
	const { rounding, slabs } = inputs;
	const relief = Fn(
		([point, grid, opening, bounds]: [Vector, ...FaceRecord[keyof FaceRecord][]]) => {
			const cell = cellPoint(inputs, { grid, opening, bounds }, point.xy);
			const mouth = openingDistance(inputs, cell, point.z);
			const recess = smoothMax(mouth, point.z.sub(opening.z), slabs.w);
			const shell = smoothMax(
				shellDistance(point, bounds, rounding.x),
				recess.negate(),
				rounding.y
			);
			const band = storeyDistance(cell.height, opening.w).sub(slabs.x);
			const slab = smoothMax(band, slabs.y.sub(point.z), slabs.x.mul(0.5));
			return smoothMax(shell.negate(), slab.negate(), slabs.x).negate();
		},
		{
			name: 'analyticFillet',
			type: 'float',
			inputs: [
				{ name: 'point', type: 'vec3' },
				{ name: 'grid', type: 'vec4' },
				{ name: 'opening', type: 'vec4' },
				{ name: 'bounds', type: 'vec4' }
			]
		}
	);
	return (point) => relief(point, record.grid, record.opening, record.bounds) as Scalar;
}

/** Building box around the entered face with rounded vertical corners and roof edges. */
function shellDistance(point: Vector, bounds: FaceRecord['bounds'], radius: Scalar): Scalar {
	const upper = point.y.sub(bounds.y).max(point.y.negate().sub(bounds.z));
	const outside = vec3(point.x.abs().sub(bounds.x), upper, point.z.negate()).add(radius).toVar();
	const inner = outside.x.max(outside.y).max(outside.z).min(0);
	return outside.max(0).length().add(inner).sub(radius);
}

/** Polynomial maximum that rounds a convex edge over `width` meters. */
function smoothMax(a: Scalar, b: Scalar, width: Scalar): Scalar {
	const overlap = width.sub(a.sub(b).abs()).max(0);
	return a.max(b).add(overlap.mul(overlap).div(width.mul(4)));
}
