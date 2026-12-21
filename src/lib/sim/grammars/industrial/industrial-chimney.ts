/** Bakes a stepped stack with a plinth, metal collar and open flue. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import type { IndustrialMembers } from './industrial-members.ts';
import { INDUSTRIAL_FINISH } from './industrial-surfaces.ts';

/** Ground center, plinth radius and mouth elevation in meters. */
export interface ChimneySite {
	readonly center: Vector3;
	readonly depth: number;
	readonly top: number;
}

/** Collar height, flue depth and flue radius of a stack head. */
const COLLAR = 0.34;
const FLUE_DEPTH = 1.1;
const FLUE_RATIO = 0.6;

/** A stepped shaft clad like the facade under a metal collar with an open, dark flue. */
export function emitChimney(members: IndustrialMembers, { center, depth, top }: ChimneySite): void {
	const axis = [center, center.clone().setY(top)] as const;
	const height = top - center.y;
	if (members.lod > 0) {
		const column = [
			[depth, 0],
			[depth, height],
			[0, height]
		] as const;
		members.drum(axis, column, 'wall');
		return;
	}
	emitShaft(members, axis, depth, height);
	emitHead(members, axis, depth, height);
}

type Axis = readonly [Vector3, Vector3];

/** Plinth and shaft, stepping in once at two thirds of the height. */
function emitShaft(members: IndustrialMembers, axis: Axis, depth: number, height: number): void {
	const plinth = Math.min(1.7, height * 0.15);
	const [collar, taper] = [height - COLLAR, height * 0.63];
	const [lower, upper] = [0.89 * depth, 0.74 * depth];
	const base = [
		[depth, 0],
		[depth, plinth],
		[lower, plinth]
	] as const;
	members.drum(axis, base, 'plinth');
	const shaft = [
		[lower, plinth],
		[lower, taper],
		[upper, taper],
		[upper, collar]
	] as const;
	members.drum(axis, shaft, 'wall');
}

/** Metal collar around a dark flue that stays open at the mouth. */
function emitHead(members: IndustrialMembers, axis: Axis, depth: number, height: number): void {
	const [lip, flue] = [0.88 * depth, FLUE_RATIO * depth];
	const rim = [
		[flue, height - COLLAR],
		[lip, height - COLLAR],
		[lip, height],
		[flue, height]
	] as const;
	members.drum(axis, rim, 'metal', INDUSTRIAL_FINISH.steel);
	const mouth = [
		[flue, height],
		[flue, height - FLUE_DEPTH],
		[0, height - FLUE_DEPTH]
	] as const;
	members.drum(axis, mouth, 'metal', INDUSTRIAL_FINISH.interior);
}
