/** Spans and bay borders of the exoskeleton in front of one wall. */

import { divideBays } from '../../facade/storey-bays.ts';
import type { TubeWall } from './tube-types.ts';
import { mitredEnd } from './wall-frame.ts';

/** Possible post on the exoskeleton axis. */
export interface ExoPost {
	/** Stable name within the tier. */
	readonly key: string;
	readonly x: number;
}

/** Distance between the exoskeleton and a wall end next to a party wall, in meters. */
export const FREE_END = 0.3;

/** Span of the exoskeleton at depth `z`; it keeps clear of free ends. */
export function exoSpan(wall: TubeWall, z: number): readonly [x0: number, x1: number] {
	const inset = Math.min(FREE_END, wall.width / 4);
	const x0 = wall.joints.start ? mitredEnd(wall, 'start', z) : inset;
	const x1 = wall.joints.end ? mitredEnd(wall, 'end', z) : wall.width - inset;
	return [x0, x1];
}

/** Posts at the bay borders of a wall at depth `z`; every shared corner belongs to one wall. */
export function exoPosts(wall: TubeWall, bay: number, z: number): ExoPost[] {
	const [x0, x1] = exoSpan(wall, z);
	const posts = divideBays(wall, bay)
		.filter(({ isOwned }) => isOwned)
		.map((span, i) => ({ key: span.key, x: i === 0 ? x0 : span.x0 }));
	return wall.joints.end ? posts : [...posts, { key: `${wall.edgeIndex}/end`, x: x1 }];
}
