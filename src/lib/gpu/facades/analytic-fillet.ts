/** Fillet relief: a rounded box minus filleted openings, crossed by set-back slab bands. */

import { Fn, vec2, vec3 } from 'three/tsl';
import type { AnalyticInputs, FaceRecord, Pair, Scalar, Vector } from './analytic-inputs.ts';
import {
	type CellPoint,
	faceExit,
	openingDistance,
	type ReliefProgram,
	roundedBox,
	smoothMax
} from './analytic-relief.ts';

/** Creates the program that marches the relief slab behind the entered face. */
export function createFilletRelief(inputs: AnalyticInputs): ReliefProgram {
	const frame = inputs.chart();
	const { grid, opening, bounds } = frame.record;
	const relief = Fn(
		([point, ...values]: [Vector, ...FaceRecord[keyof FaceRecord][]]) => {
			const record = { grid: values[0], opening: values[1], bounds: values[2] };
			const upper = point.y.sub(record.bounds.y).max(point.y.negate().sub(record.bounds.z));
			const planes = vec3(point.x.abs().sub(record.bounds.x), upper, point.z.negate());
			const shell = roundedBox(planes, inputs.rounding.x);
			return carveOpenings(inputs, record, shell, point);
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
	return {
		frame,
		distance: (point) => relief(point, grid, opening, bounds) as Scalar,
		back: opening.z,
		exit: (direction) => faceExit(frame, direction),
		locate: (hit) => ({ chart: frame, hit, cell: openingCell(inputs, frame.record, hit.point.xy) })
	};
}

/** Carves the nearest opening of a wall out of `shell` and lays the slab bands across it. */
export function carveOpenings(
	inputs: AnalyticInputs,
	record: Pick<FaceRecord, 'grid' | 'opening'>,
	shell: Scalar,
	point: Vector
): Scalar {
	const { rounding, slabs } = inputs;
	const cell = openingCell(inputs, record, point.xy);
	const mouth = openingDistance(inputs, cell, point.z);
	const recess = smoothMax(mouth, point.z.sub(record.opening.z), slabs.w);
	const wall = smoothMax(shell, recess.negate(), rounding.y);
	const band = storeyDistance(cell.height, record.opening.w).sub(slabs.x);
	const slab = smoothMax(band, slabs.y.sub(point.z), slabs.x.mul(0.5));
	return smoothMax(wall.negate(), slab.negate(), slabs.x).negate();
}

/** Finds the nearest opening. Clamping keeps margins and crowns solid. */
export function openingCell(
	{ slabs }: AnalyticInputs,
	{ grid, opening }: Pick<FaceRecord, 'grid' | 'opening'>,
	chart: Pair
): CellPoint {
	const shifted = chart.add(grid.xy.mul(grid.zw).mul(0.5)).toVar();
	const address = shifted.div(grid.xy).floor().clamp(vec2(0), grid.zw.sub(1)).toVar();
	const at = shifted.sub(address.add(0.5).mul(grid.xy));
	const rise = address.y.add(0.5).div(grid.w).sub(0.5);
	const half = opening.xy.mul(vec2(rise.mul(slabs.z).mul(0.4).add(1), 1));
	return { at, address, half, height: shifted.y };
}

/** Distance to the nearest storey line, in meters. */
function storeyDistance(height: Scalar, spacing: Scalar): Scalar {
	const storey = height.div(spacing);
	return storey.sub(storey.round()).abs().mul(spacing);
}
