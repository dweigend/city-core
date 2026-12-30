/** Relates wall cells to openings, sills and mortar joints. */

import { createSurfaceField, type SurfaceField } from '../contracts/surface-field.ts';
import type { WallOpening, WallSurface } from '../contracts/surfaces.ts';
import { HYDROLOGY_CELL } from './exposure.ts';

/** Extra retention of a mortar joint. */
const JOINT_BONUS = 0.24;
/** Half width in meters of a horizontal and a vertical joint zone. */
const JOINT_ZONE = { bed: 0.06, head: 0.05 } as const;

/** 1 on masonry cells and 0 where the cell center lies in an opening. */
export function masonryMask(wall: WallSurface): SurfaceField {
	const field = createSurfaceField(wall.key, wall.width, wall.height, HYDROLOGY_CELL);
	const { cols, rows, data } = field;
	for (let i = 0; i < data.length; i++) {
		const u = (((i % cols) + 0.5) / cols) * wall.width;
		const v = ((Math.floor(i / cols) + 0.5) / rows) * wall.height;
		data[i] = openingAt(wall.openings, u, v) ? 0 : 1;
	}
	return field;
}

/** Opening that contains a wall point. */
export function openingAt(
	openings: readonly WallOpening[],
	u: number,
	v: number
): WallOpening | undefined {
	return openings.find(({ u0, v0, u1, v1 }) => u >= u0 && u <= u1 && v >= v0 && v <= v1);
}

/** Opening whose sill lies less than about one cell above a wall point. */
export function sillAbove(
	openings: readonly WallOpening[],
	u: number,
	v: number,
	cellHeight: number
): WallOpening | undefined {
	return openings.find(
		({ u0, v0, u1 }) => u >= u0 && u <= u1 && v < v0 && v0 - v <= cellHeight * 1.1
	);
}

/** Retention score in [0, 1], raised along bed and head joints. */
export function jointRetention(
	{ jointPitch: [pitchU, pitchV] }: WallSurface,
	u: number,
	v: number,
	base: number
): number {
	const toHead = Math.min(u % pitchU, pitchU - (u % pitchU));
	const toBed = Math.min(v % pitchV, pitchV - (v % pitchV));
	const isJoint = toBed < JOINT_ZONE.bed || toHead < JOINT_ZONE.head;
	return Math.min(1, base + (isJoint ? JOINT_BONUS : 0));
}
