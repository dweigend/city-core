/** Cantilevered photovoltaic awnings: framed modules on steel arms, sloping away from the wall. */

import { MaterialRole } from '../../facade/facade-types.ts';
import type { Point } from '../core/eco-curve.ts';
import { buildMember } from '../core/eco-member.ts';
import type { OrganicSurface, Section } from '../core/eco-surface.ts';
import { type GalleryFrame, STEEL } from './solar-gallery-frame.ts';

/** One row of modules between two wall positions, in meters and radians. */
export interface AwningSpec {
	readonly x0: number;
	readonly x1: number;
	/** Modules in the row; a single one may continue around a building corner. */
	readonly count: number;
	/** Height of the upper edge at the gallery front. */
	readonly y: number;
	/** Length down the slope and angle below the horizon. */
	readonly length: number;
	readonly tilt: number;
}

/** `matMeta.z` of photovoltaic cells, and of their plain frames, which must not be perforated. */
const CELLS = 0.92;
const PLAIN_FRAME = 0.97;
const THICKNESS = 0.06;
const GAP = 0.05;

/** Builds the modules of a row and the arm that carries their first end. */
export function buildAwning(frame: GalleryFrame, spec: AwningSpec): void {
	const { opaque, tier, front, isTight } = frame;
	const { x0, x1, count, y, tilt } = spec;
	const length = Math.min(spec.length, (tier.outReach - front) / Math.cos(tilt));
	const [run, fall] = [length * Math.cos(tilt), length * Math.sin(tilt)];
	const [liftZ, liftY] = [THICKNESS * Math.sin(tilt), THICKNESS * Math.cos(tilt)];
	const section: Section = [
		[front, y],
		[front + run, y - fall],
		[front + run + liftZ, y - fall + liftY],
		[front + liftZ, y + liftY]
	];
	const pitch = (x1 - x0) / count;
	for (let i = 0; i < count; i++) {
		// Rows from corner to corner stay closed, all others end short of the post.
		const start = x0 === 0 && count === 1 ? x0 : x0 + i * pitch + GAP;
		const end = x1 === opaque.wall.width && count === 1 ? x1 : x0 + (i + 1) * pitch - GAP;
		buildModule(opaque, [start, end], section);
	}
	if (opaque.lod === 0 && !isTight) buildArm(frame, spec, [run * 0.8, fall * 0.8]);
}

/** Photovoltaic face in a plain metal frame. */
function buildModule(
	opaque: OrganicSurface,
	[x0, x1]: readonly [number, number],
	section: Section
): void {
	const { metal, spandrel } = MaterialRole;
	opaque.paint(0.35, PLAIN_FRAME, 0.92);
	opaque.sweep([metal, metal, null, metal], [x0, x1], () => section);
	opaque.paint(0.35 + 0.25 * Math.sin(x0 * 7) ** 2, CELLS, 0.97);
	const [, , [edgeZ, edgeY], [ridgeZ, ridgeY]] = section;
	const edge = (z: number, y: number): Point[] => [
		[x0, y, z],
		[x1, y, z]
	];
	opaque.loft(spandrel, [edge(edgeZ, edgeY), edge(ridgeZ, ridgeY)]);
}

/** Steel strut below the start of a row; the next row brings the one at its end. */
function buildArm(
	{ opaque, front }: GalleryFrame,
	{ x0, y }: AwningSpec,
	[run, fall]: readonly [number, number]
): void {
	opaque.paint(0.55, STEEL, 0.85);
	buildMember(opaque, {
		path: [
			[x0, y - fall - 0.35, front - 0.03],
			[x0, y - fall, front + run]
		],
		radius: 0.035,
		sides: 3,
		role: MaterialRole.metal
	});
}
