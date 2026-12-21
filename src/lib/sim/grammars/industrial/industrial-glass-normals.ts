/** Smooth shading normals that carry reflections across the soft folds of curved walls. */

import { edgeNormal } from '../../envelope/ring-mitre.ts';
import type { Vec2, Vec3 } from '../../ports.ts';
import type { WallCourse } from './industrial-courses.ts';

/** Samples the shading normal at an edge fraction and a course fraction. */
export type GlassNormal = (u: number, v: number) => Vec3;

/** Folds of at least this angle in radians stay crisp, like the corners of the ribs. */
const SOFT_FOLD = (32 * Math.PI) / 180;

/**
 * Continuous normal field of one wall: the mean of both faces on every soft fold, linear between.
 * Neighboring panes sample equal normals on a shared fold. Undefined on a wall without soft folds.
 */
export function glassNormals(course: WallCourse): GlassNormal | undefined {
	const { tier, edge, bottom, height } = course;
	const { reference, profile } = tier;
	const count = reference.length;
	const own = edgeNormal(reference, edge);
	const [start, end] = [(edge + count - 1) % count, (edge + 1) % count].map((neighbor) =>
		softMean(own, edgeNormal(reference, neighbor))
	);
	const pitches = wallPitches(course, own);
	const curved = start !== own || end !== own || pitches.some((pitch) => pitch !== pitches[0]);
	if (!curved) return;
	return (u, v) => {
		const [x, z] = [start[0] + (end[0] - start[0]) * u, start[1] + (end[1] - start[1]) * u];
		const pitch = pitchAt(profile, pitches, bottom + height * v);
		const flat = Math.cos(pitch) / Math.hypot(x, z);
		return [x * flat, Math.sin(pitch), z * flat];
	};
}

/** Upward pitch of the wall normal in radians at both ends of every profile segment. */
function wallPitches({ tier, edge }: WallCourse, [x, z]: Vec2): number[] {
	const { profile } = tier;
	const next = (edge + 1) % tier.reference.length;
	const reach = ({ ring }: (typeof profile)[number]) =>
		((ring[edge][0] + ring[next][0]) * x + (ring[edge][1] + ring[next][1]) * z) / 2;
	const faces = profile
		.slice(1)
		.map((station, i) =>
			Math.atan2(reach(profile[i]) - reach(station), Math.max(station.y - profile[i].y, 1e-6))
		);
	const blend = (pitch: number, neighbor = pitch) =>
		Math.abs(pitch - neighbor) < SOFT_FOLD ? (pitch + neighbor) / 2 : pitch;
	return faces.flatMap((pitch, i) => [blend(pitch, faces[i - 1]), blend(pitch, faces[i + 1])]);
}

function pitchAt(profile: WallCourse['tier']['profile'], pitches: readonly number[], y: number) {
	if (profile.length < 2) return 0;
	const above = profile.findIndex((station, i) => i > 0 && station.y >= y);
	const upper = above < 0 ? profile.length - 1 : above;
	const [from, to] = [profile[upper - 1].y, profile[upper].y];
	const share = to > from ? Math.min(1, Math.max(0, (y - from) / (to - from))) : 0;
	const [low, high] = [pitches[2 * upper - 2], pitches[2 * upper - 1]];
	return low + (high - low) * share;
}

/** Mean direction of two faces that meet in a soft fold, otherwise the first face unchanged. */
function softMean(own: Vec2, neighbor: Vec2): Vec2 {
	const cosine = own[0] * neighbor[0] + own[1] * neighbor[1];
	if (cosine <= Math.cos(SOFT_FOLD) || cosine > 1 - 1e-9) return own;
	const length = Math.hypot(own[0] + neighbor[0], own[1] + neighbor[1]);
	return [(own[0] + neighbor[0]) / length, (own[1] + neighbor[1]) / length];
}
