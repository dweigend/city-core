/** Marches one relief program through the hull with a fixed budget and no nested loop. */

import { Break, float, If, Loop, mix, vec3 } from 'three/tsl';
import type { AnalyticInputs, Scalar, Vector } from './analytic-inputs.ts';
import type { ReliefField, ReliefHit, ReliefProgram } from './analytic-relief.ts';

/** Evaluation budget per ray: 48 steps, 5 halvings and 6 normal samples. */
const MARCH = { steps: 48, halvings: 5, relax: 0.96, growth: 0.5, trust: 0.3 } as const;
/** Smallest step and normal reach in meters; both grow with the pixel footprint. */
const FINEST = { step: 0.004, normal: 0.005 } as const;

/** Hit in the axes of the ray frame. */
interface MarchedHit extends ReliefHit {
	/** Distance from the entry point, and whether the ray left the hull without a surface. */
	readonly travel: Scalar;
	readonly isMiss: ReturnType<Scalar['greaterThan']>;
}

/**
 * Finds the first surface between the entry point and the back of the relief or hull. A ray that
 * spends all steps keeps its last position and shades as concrete, so grazing views open no holes.
 * Steps grow with the slope of the distance, up to where two safe spheres would still touch. If they
 * do not, the ray returns to the edge of the first one, so it skips no surface.
 */
export function marchRelief(program: ReliefProgram, { optics }: AnalyticInputs): MarchedHit {
	const { distance: field } = program;
	const { start, direction, pixel, finest, exit, back, pace } = marchRay(program, optics);
	const [travel, before, reach] = [0, 0, 0].map((start) => float(start).toVar());
	const valueAt = (distance: Scalar) => field(start.add(direction.mul(distance)));
	const slope = float(-1).toVar();
	Loop(MARCH.steps, () => {
		const radius = valueAt(travel).mul(pace).toVar();
		const step = travel.sub(before).toVar();
		If(step.greaterThan(radius.max(0).add(reach).add(1e-4)), () => {
			travel.assign(before.add(reach));
			slope.assign(-1);
		}).Else(() => {
			If(radius.lessThanEqual(1e-4).or(travel.greaterThan(exit)), () => void Break());
			const change = radius.sub(reach).div(step.max(1e-4)).clamp(-1, MARCH.growth);
			slope.assign(mix(slope, change, MARCH.trust));
			before.assign(travel);
			reach.assign(radius.max(finest));
			travel.assign(travel.add(radius.mul(2).div(slope.oneMinus()).max(finest)).min(back));
		});
	});
	const isMiss = travel.greaterThan(exit).toVar();
	Loop(MARCH.halvings, () => {
		const middle = before.add(travel).mul(0.5).toVar();
		const isSolid = valueAt(middle).lessThanEqual(0).toVar();
		travel.assign(isSolid.select(middle, travel));
		before.assign(isSolid.select(before, middle));
	});
	const point = start.add(direction.mul(travel)).toVar();
	const normal = gradient(field, point, pixel.mul(0.5).max(FINEST.normal)).toVar();
	return { point, normal, travel, isMiss, direction, pixel };
}

/** Fixes the ray, pixel footprint and travel limits before the two loops. */
function marchRay(
	{ frame, back: solid, exit: leave, stretch }: ReliefProgram,
	optics: AnalyticInputs['optics']
) {
	const start = frame.start.toVar();
	const eye = frame.ray.length().toVar();
	const direction = frame.ray.div(eye).toVar();
	const pixel = eye.mul(optics.w).toVar();
	const finest = pixel.max(FINEST.step).toVar();
	const exit = leave(direction).toVar();
	// Everything behind a relief depth is solid, so the back plane bounds every ray.
	const back = (solid?.add(finest).div(direction.z.max(1e-4)) ?? exit.add(finest)).toVar();
	const pace = float(MARCH.relax)
		.div(stretch?.(direction) ?? 1)
		.toVar();
	return { start, direction, pixel, finest, exit, back, pace };
}

/** Central differences, turned from depth to the outward axis of the face. */
function gradient(field: ReliefField, point: Vector, reach: Scalar): Vector {
	const along = (x: number, y: number, z: number) => {
		const step = vec3(x, y, z).mul(reach);
		return field(point.add(step)).sub(field(point.sub(step)));
	};
	return vec3(along(1, 0, 0), along(0, 1, 0), along(0, 0, 1).negate()).normalize();
}
