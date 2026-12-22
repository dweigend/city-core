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
import type { BuildingLattice } from './industrial-topology.ts';

/** Palette tone indices written to `matMeta.y` on hull and member vertices. */
export const INDUSTRIAL_TONE = Object.freeze({
	wall: 0,
	plinth: 1,
	trim: 2,
	roof: 3,
	metal: 4,
	accent: 5,
	pipe: 6,
	infill: 7
});

/** Surface finish codes written to `matMeta.z` on hull and member vertices. */
export const INDUSTRIAL_FINISH = Object.freeze({
	cladding: 0,
	matte: 1,
	roof: 2,
	interior: 3,
	steel: 4,
	pipe: 5,
	louver: 6
});

/** Opening pane codes: `matMeta.w` modulo `INDUSTRIAL_PANE_CODES` on glass and door vertices. */
export const INDUSTRIAL_PANE = Object.freeze({
	rect: 0,
	door: 1,
	arch: 2,
	round: 3
});
/** Distant wall codes: `matMeta.w` modulo `INDUSTRIAL_WALL_CODES` on flat LOD 2 panels. */
export const INDUSTRIAL_WALL = Object.freeze({ body: 0, plinth: 1, gate: 2, crown: 3 });
/** Strides of the storey and bay counts packed above the distant wall code. */
export const INDUSTRIAL_WALL_CODES = 4;
export const INDUSTRIAL_WALL_STOREYS = 1024;
/** Stride of the room key packed above the pane code in `matMeta.w`. */
export const INDUSTRIAL_PANE_CODES = 4;
/** Distinct room keys, few enough that interpolated 32-bit floats round back to the packed value. */
export const INDUSTRIAL_ROOMS = 1024;

const TONES = {
	wall: [Role.wall, INDUSTRIAL_TONE.wall],
	plinth: [Role.plinth, INDUSTRIAL_TONE.plinth],
	trim: [Role.trim, INDUSTRIAL_TONE.trim],
	roof: [Role.roof, INDUSTRIAL_TONE.roof],
	metal: [Role.metal, INDUSTRIAL_TONE.metal],
	accent: [Role.accent, INDUSTRIAL_TONE.accent],
	pipe: [Role.metal, INDUSTRIAL_TONE.pipe],
	infill: [Role.spandrel, INDUSTRIAL_TONE.infill]
} as const;

/** Named industrial tones shared by the hull and baked members. */
export type IndustrialTone = keyof typeof TONES;

/** Named surface finish code written to `matMeta.z`. */
export type IndustrialFinish = (typeof INDUSTRIAL_FINISH)[keyof typeof INDUSTRIAL_FINISH];

/** Encodes a neutral role, tone index and geometry finish. */
export function surfaceMeta(tone: IndustrialTone, finish: IndustrialFinish): IndustrialMeta {
	return [...TONES[tone], finish, 0];
}

/** Fixed role, tone and finish encodings for the industrial hull. */
export const SurfaceMeta = Object.freeze({
	wall: surfaceMeta('wall', INDUSTRIAL_FINISH.cladding),
	plinth: surfaceMeta('plinth', INDUSTRIAL_FINISH.cladding),
	reveal: surfaceMeta('trim', INDUSTRIAL_FINISH.matte),
	roof: surfaceMeta('roof', INDUSTRIAL_FINISH.roof),
	spandrel: surfaceMeta('infill', INDUSTRIAL_FINISH.matte),
	interior: surfaceMeta('infill', INDUSTRIAL_FINISH.interior),
	cap: surfaceMeta('trim', INDUSTRIAL_FINISH.roof),
	louver: surfaceMeta('metal', INDUSTRIAL_FINISH.louver)
});

/** Writers, interior visibility and roof cover for one facade build. */
export interface HullStreams {
	readonly lod: FacadeLod;
	/** Detail tier of the build, see `INDUSTRIAL_DETAIL`. */
	readonly detail: number;
	/** Tiers that can cover a roof. Omitted for a crown, whose flat top carries no parapet. */
	readonly cover?: BuildingLattice;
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
	const vertices = [
		wallVertex(course, lower[0], lower[2]),
		wallVertex(course, lower[1], lower[2]),
		wallVertex(course, upper[1], upper[2]),
		wallVertex(course, upper[0], upper[2])
	] as const;
	streams.opaque.quad(vertices, outward, meta);
	if (streams.interior) streams.opaque.quad(vertices, opposite(outward), SurfaceMeta.interior);
}

/** Flips a unit direction for a face seen from the reverse side. */
export function opposite([x, y, z]: Vec3): Vec3 {
	return [-x, -y, -z];
}
