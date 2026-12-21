/** Bakes a tapered stack with a plinth, metal collar and open flue. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import type { IndustrialMembers } from './industrial-members.ts';
import { UP } from './industrial-sections.ts';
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

/** A tapered brick shaft under a metal collar with an open, dark flue. */
export function emitChimney(members: IndustrialMembers, { center, depth, top }: ChimneySite): void {
	const axis = [center, center.clone().setY(top)] as const;
	if (members.lod > 0) {
		members.pipe(axis[0], axis[1], depth, 'wall');
		return;
	}
	const height = top - center.y;
	const plinth = Math.min(1.7, height * 0.15);
	const [collar, taper] = [height - COLLAR, height * 0.63];
	const [lower, upper, lip, flue] = [0.89, 0.74, 0.88, FLUE_RATIO].map((share) => share * depth);
	members.pipe(center, center.clone().addScaledVector(UP, plinth), depth, 'plinth');
	const shaft = [
		[lower, plinth],
		[lower, taper],
		[upper, taper],
		[upper, collar]
	] as const;
	members.turned(axis, shaft, 'wall');
	const rim = [
		[flue, collar],
		[lip, collar],
		[lip, height],
		[flue, height]
	] as const;
	members.turned(axis, rim, 'metal');
	const mouth = [
		[flue, height],
		[flue, height - FLUE_DEPTH],
		[0, height - FLUE_DEPTH]
	] as const;
	members.turned(axis, mouth, 'metal', INDUSTRIAL_FINISH.interior);
}
