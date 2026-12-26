/** Twist relief: a filleted building whose level storeys turn around the vertical axis. */

import { cross, Fn, vec2, vec3 } from 'three/tsl';
import { carveOpenings, openingCell } from './analytic-fillet.ts';
import {
	type AnalyticInputs,
	type FaceRecord,
	project,
	type Scalar,
	type Vector
} from './analytic-inputs.ts';
import {
	openingDistance,
	type ReliefHit,
	type ReliefProgram,
	roundedBox,
	type SurfacePlace,
	smoothMax
} from './analytic-relief.ts';

/** Depth tolerance in meters that assigns the deck and the inner parapet to the roof. */
const DECK_EDGE = 0.05;

/** Records of the three face kinds; `sides` face east and west, `fronts` north and south. */
interface Faces {
	readonly sides: FaceRecord;
	readonly roof: FaceRecord;
	readonly fronts: FaceRecord;
}

/** Creates the program that marches the whole hull, since turned walls leave its faces. */
export function createTwistRelief(inputs: AnalyticInputs): ReliefProgram {
	const frame = inputs.body();
	const faces = { sides: inputs.face(0), roof: inputs.face(1), fronts: inputs.face(2) };
	const relief = Fn(([point]: [Vector]) => turnedDistance(inputs, faces, point), {
		name: 'analyticTwist',
		type: 'float',
		inputs: [{ name: 'point', type: 'vec3' }]
	});
	return {
		frame,
		distance: (point) => relief(point) as Scalar,
		stretch: (direction) => turnStretch(inputs, direction),
		exit: (direction) => boxExit(inputs, frame.start, direction),
		locate: (hit) => locate(inputs, faces, frame.sun, hit)
	};
}

/**
 * Lipschitz bound along a ray: a meter of height adds at most `form.y` meters sideways. Steps
 * divided by it stay inside of the air, and level rays keep their full length.
 */
function turnStretch({ form }: AnalyticInputs, direction: Vector): Scalar {
	const height = direction.y.abs();
	return vec2(direction.xz.length().add(height.mul(form.y)), height).length();
}

/** Distance to the straight building at the point turned back by its height. */
function turnedDistance(inputs: AnalyticInputs, { sides, roof, fronts }: Faces, point: Vector) {
	const { rounding, slabs } = inputs;
	const local = turn(point, turnAngle(inputs, point.y).negate()).toVar();
	const planes = local.xz.abs().sub(vec2(fronts.bounds.x, sides.bounds.x)).toVar();
	const isSide = planes.x.greaterThan(planes.y).toVar();
	const wall = {
		grid: isSide.select(sides.grid, fronts.grid).toVar(),
		opening: isSide.select(sides.opening, fronts.opening).toVar()
	};
	const drop = fronts.bounds.y.sub(local.y).toVar();
	const upper = drop.negate().max(local.y.negate().sub(fronts.bounds.z));
	const shell = roundedBox(vec3(planes.x, upper, planes.y), rounding.x);
	const depth = planes.x.max(planes.y).negate();
	const across = isSide.select(local.z, local.x);
	const walls = carveOpenings(inputs, wall, shell, vec3(across, local.y, depth));
	const mouth = openingDistance(inputs, { at: local.xz, half: roof.opening.xy }, drop);
	const deck = smoothMax(mouth, drop.sub(roof.opening.z), slabs.w);
	return smoothMax(walls, deck.negate(), rounding.y);
}

/** Turns the axes of the struck wall or roof back into the hull and projects the hit onto them. */
function locate(
	inputs: AnalyticInputs,
	{ sides, roof, fronts }: Faces,
	sun: Vector,
	rayHit: ReliefHit
): SurfacePlace {
	const { point } = rayHit;
	const angle = turnAngle(inputs, point.y).toVar();
	const local = turn(point, angle.negate()).toVar();
	const planes = local.xz.abs().sub(vec2(fronts.bounds.x, sides.bounds.x)).toVar();
	const isSide = planes.x.greaterThan(planes.y).toVar();
	const drop = fronts.bounds.y.sub(point.y);
	const isDeck = drop.lessThan(roof.opening.z.add(DECK_EDGE));
	const isRoof = isDeck.and(planes.x.max(planes.y).lessThan(-DECK_EDGE)).toVar();
	const facing = isSide.select(vec3(local.x.sign(), 0, 0), vec3(0, 0, local.z.sign()));
	const outward = turn(isRoof.select(vec3(0, 1, 0), facing), angle).toVar();
	const up = turn(isRoof.select(vec3(0, 0, -1), vec3(0, 1, 0)), angle).toVar();
	const along = cross(up, outward).toVar();
	const axes = { along, up, outward };
	const pick = (key: keyof FaceRecord) =>
		isRoof.select(roof[key], isSide.select(sides[key], fronts[key])).toVar();
	const record = { grid: pick('grid'), opening: pick('opening'), bounds: pick('bounds') };
	const depth = isRoof.select(drop, planes.x.max(planes.y).negate());
	const place = vec3(project(point, axes).xy, depth).toVar();
	const start = vec3(place.xy, 0);
	const hit = projectHit(rayHit, place, axes);
	const light = project(sun.mul(vec3(1, 1, -1)), axes).toVar();
	const chart = { record, start, ray: hit.direction, ...axes, sun: light };
	return { chart, hit, cell: openingCell(inputs, record, place.xy) };
}

function projectHit(
	{ normal, direction, pixel }: ReliefHit,
	place: Vector,
	axes: Parameters<typeof project>[1]
): ReliefHit {
	// The body frame points its outward axis north, against the third axis of its points.
	return {
		point: place,
		normal: project(normal.mul(vec3(1, 1, -1)), axes).toVar(),
		direction: project(direction, axes)
			.mul(vec3(1, 1, -1))
			.toVar(),
		pixel
	};
}

/** Angle of the section at a height; it is zero halfway between the ground and the top. */
function turnAngle({ form, hull }: AnalyticInputs, height: Scalar): Scalar {
	return height.sub(hull.w).mul(form.x);
}

function turn(point: Vector, angle: Scalar): Vector {
	const cos = angle.cos().toVar();
	const sin = angle.sin().toVar();
	const { x, y, z } = point;
	return vec3(x.mul(cos).add(z.mul(sin)), y, z.mul(cos).sub(x.mul(sin)));
}

/** Distance along the ray to the nearest exit plane of the authored box. */
function boxExit({ hull }: AnalyticInputs, start: Vector, direction: Vector): Scalar {
	const place = start.sub(vec3(0, hull.w, 0));
	const span = hull.xyz.sub(place.mul(direction.sign())).div(direction.abs().max(1e-5)).toVar();
	return span.x.min(span.y).min(span.z);
}
