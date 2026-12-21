/** Neutral industrial metadata and wall panels shared by the hull and openings. */

import type { Vec3 } from '../../ports.ts';
import { type FacadeLod, MaterialRole as Role } from '../facade/facade-types.ts';
import {
	sectionHeights,
	type WallCourse,
	type WallSection,
	wallVertex
} from './industrial-courses.ts';
import type { IndustrialMeshWriter, IndustrialMeta } from './industrial-mesh.ts';

const TONES = {
	wall: [Role.wall, 0],
	plinth: [Role.plinth, 1],
	trim: [Role.trim, 2],
	roof: [Role.roof, 3],
	metal: [Role.metal, 4],
	accent: [Role.accent, 5],
	pipe: [Role.metal, 6]
} as const;

/** Named industrial tones shared by the hull and baked members. */
export type IndustrialTone = keyof typeof TONES;

/** Encodes a neutral role, tone index and geometry finish. */
export function surfaceMeta(tone: IndustrialTone, finish: number): IndustrialMeta {
	return [...TONES[tone], finish, 0];
}

/** Fixed role, tone and finish encodings for the industrial hull. */
export const SurfaceMeta = Object.freeze({
	wall: surfaceMeta('wall', 0),
	plinth: surfaceMeta('plinth', 0),
	reveal: surfaceMeta('trim', 1),
	roof: surfaceMeta('roof', 2),
	spandrel: [Role.spandrel, TONES.pipe[1], 1, 0] as const,
	interior: [Role.spandrel, TONES.pipe[1], 3, 0] as const
});

/** Writers and interior visibility for one facade build. */
export interface HullStreams {
	readonly lod: FacadeLod;
	readonly opaque: IndustrialMeshWriter;
	readonly glass: IndustrialMeshWriter;
	readonly interior: boolean;
}

/** Emits a solid strip, split at each fold of the Envelope profile. */
export function solidStrip(
	streams: HullStreams,
	course: WallCourse,
	bounds: readonly [left: number, right: number, bottom: number, top: number],
	meta: IndustrialMeta
): void {
	const [left, right, bottom, top] = bounds;
	if (top <= bottom || right <= left) return;
	const heights = sectionHeights(course, bottom, top);
	for (let i = 1; i < heights.length; i++) {
		wallPanel(streams, course, [left, right, heights[i - 1]], [left, right, heights[i]], meta);
	}
}

/** Emits one planar exterior patch and its inward dark face when rooms are visible. */
export function wallPanel(
	streams: HullStreams,
	course: WallCourse,
	lower: WallSection,
	upper: WallSection,
	meta: IndustrialMeta
): void {
	const { outward } = course;
	const at = (u: number, v: number) =>
		wallVertex(course, u, v, 0, meta[0] === Role.distant ? [u, v] : undefined);
	const vertices = [
		at(lower[0], lower[2]),
		at(lower[1], lower[2]),
		at(upper[1], upper[2]),
		at(upper[0], upper[2])
	] as const;
	streams.opaque.quad(vertices, outward, meta);
	if (streams.interior) streams.opaque.quad(vertices, opposite(outward), SurfaceMeta.interior);
}

/** Flips a unit direction for a face seen from the reverse side. */
export function opposite([x, y, z]: Vec3): Vec3 {
	return [-x, -y, -z];
}
