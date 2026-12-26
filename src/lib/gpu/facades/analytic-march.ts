/** Marches the thin relief slab of the entered face with a fixed budget and no nested loop. */

import { Break, float, If, Loop, vec3 } from 'three/tsl';
import type { ReliefField } from './analytic-fields.ts';
import type { AnalyticInputs, FaceChart, Scalar, Vector } from './analytic-inputs.ts';

/** Evaluation budget per ray: 48 steps, 5 halvings and 6 normal samples. */
const MARCH = { steps: 48, halvings: 5, relax: 0.96 } as const;
/** Smallest step and normal reach in meters; both grow with the pixel footprint. */
const FINEST = { step: 0.004, normal: 0.005 } as const;

/** Surface found behind one pixel, in the local axes of the entered face. */
export interface ReliefHit {
	readonly point: Vector;
	readonly normal: Vector;
	/** Distance from the entry point, and whether the ray left the hull without a surface. */
	readonly travel: Scalar;
	readonly isMiss: ReturnType<Scalar['greaterThan']>;
	/** Unit ray direction and width of the pixel at the surface, in meters. */
	readonly direction: Vector;
	readonly pixel: Scalar;
}

/**
 * Finds the first surface between the wall plane and the back of the relief. A ray that spends all
 * steps keeps its last position and shades as concrete, so grazing views never open holes.
 */
export function marchRelief(
	field: ReliefField,
	{ entry, ray, record }: FaceChart,
	{ optics }: AnalyticInputs
): ReliefHit {
	const start = vec3(entry, 0).toVar();
	const eye = ray.length().toVar();
	const direction = ray.div(eye).toVar();
	const pixel = eye.mul(optics.w).toVar();
	const finest = pixel.max(FINEST.step).toVar();
	// Everything behind the relief depth is solid, so the back plane bounds every ray.
	const back = record.opening.z.add(finest).div(direction.z.max(1e-4)).toVar();
	const exit = hullExit(start, direction, record.bounds).toVar();
	const travel = float(0).toVar();
	const before = float(0).toVar();
	const valueAt = (distance: Scalar) => field(start.add(direction.mul(distance)));
	Loop(MARCH.steps, () => {
		const gap = valueAt(travel).toVar();
		If(gap.lessThanEqual(1e-4).or(travel.greaterThan(exit)), () => void Break());
		before.assign(travel);
		travel.assign(travel.add(gap.mul(MARCH.relax).max(finest)).min(back));
	});
	const isMiss = travel.greaterThan(exit).toVar();
	Loop(MARCH.halvings, () => {
		const middle = before.add(travel).mul(0.5).toVar();
		const isSolid = valueAt(middle).lessThanEqual(0).toVar();
		travel.assign(isSolid.select(middle, travel));
		before.assign(isSolid.select(before, middle));
	});
	const point = start.add(direction.mul(travel)).toVar();
	const normal = slope(field, point, pixel.mul(0.5).max(FINEST.normal)).toVar();
	return { point, normal, travel, isMiss, direction, pixel };
}

/** Distance to the sides, the top or the bottom of the chart. */
function hullExit(start: Vector, direction: Vector, bounds: FaceChart['record']['bounds']): Scalar {
	const side = bounds.x.sub(start.x.mul(direction.x.sign()));
	const across = side.div(direction.x.abs().max(1e-5));
	const level = direction.y.greaterThan(0).select(bounds.y.sub(start.y), bounds.z.add(start.y));
	return across.min(level.div(direction.y.abs().max(1e-5)));
}

/** Central differences, turned from depth to the outward axis of the face. */
function slope(field: ReliefField, point: Vector, reach: Scalar): Vector {
	const along = (x: number, y: number, z: number) => {
		const step = vec3(x, y, z).mul(reach);
		return field(point.add(step)).sub(field(point.sub(step)));
	};
	return vec3(along(1, 0, 0), along(0, 1, 0), along(0, 0, 1).negate()).normalize();
}
