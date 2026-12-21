/** Straight steel truss between two points and the member profile of every industrial truss. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import type { IndustrialMembers } from './industrial-members.ts';
import { UP } from './industrial-sections.ts';
import { type FrameSpec, flushFrame } from './industrial-sweeps.ts';

/** Chord, post and depth of every industrial steel truss. */
export const TRUSS: FrameSpec = { chord: 0.15, post: 0.12, depth: 0.15 };

/** Emits a flush steel truss: full-width chords, posts between them and mirror-symmetric webs. */
export function warrenTruss(
	members: IndustrialMembers,
	start: Vector3,
	end: Vector3,
	depth: number,
	accent = false
): void {
	const panels = 2 * Math.max(1, Math.min(8, Math.round(start.distanceTo(end) / 3.2)));
	const raised = (point: Vector3) => point.clone().addScaledVector(UP, depth);
	flushFrame(members, [start, end], [raised(start), raised(end)], TRUSS, [
		panels,
		accent ? 'accent' : 'metal'
	]);
}
