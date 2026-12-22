/** Shared arch head: the normalized profile, the measured opening and the segmented head. */

import { MaterialRole as Role } from '../facade/facade-types.ts';
import { ramp } from './historic-params.ts';
import type { WallSite } from './historic-topology.ts';

/** One measured window or door opening in wall-local meters. */
export interface Opening {
	/** Entrance door of the portal bay instead of a glazed window. */
	readonly door: boolean;
	readonly center: number;
	/** Half the clear opening width. */
	readonly radius: number;
	readonly sill: number;
	/** Height where the arch head starts. */
	readonly spring: number;
	/** Crown height of the arch head. */
	readonly head: number;
	/** Top of the story band. */
	readonly top: number;
	/** Arch rise from spring to head. */
	readonly rise: number;
	/** Depth of the wall face around the opening (oriel front or `0`). */
	readonly depth: number;
	/** Depth of the recessed pane or door leaf. */
	readonly pane: number;
	/** Stone surround width; below `MIN_TRIM` no surround is built. */
	readonly trim: number;
}

/** Smallest surround width in meters that is built at all. */
export const MIN_TRIM = 0.01;
/** Projection of the flat surrounds of side and court walls in meters. */
export const FLAT_PROJECTION = 0.018;
/** Circle radius, center offset and rise of the segmental head, in half-widths. */
const SEGMENT_RADIUS = 1.45;
const SEGMENT_CENTER = 1.05;
const SEGMENT_RISE = 0.4;
/** Smallest rise in meters that is still segmented. */
const MIN_RISE = 0.003;

/** Normalized head height at `x` in [-1, 1], blending segmental, round and pointed arches. */
export function archHeight(x: number, arch: number): number {
	const distance = Math.min(1, Math.abs(x));
	const segment = (Math.sqrt(SEGMENT_RADIUS ** 2 - distance ** 2) - SEGMENT_CENTER) / SEGMENT_RISE;
	const round = Math.sqrt(1 - distance ** 2);
	const pointed = 1 - distance ** 0.74 * 0.72 - distance ** 6 * 0.28;
	const shape = segment + (round - segment) * ramp(arch, 0.33, 0.67);
	return shape + (pointed - shape) * ramp(arch, 0.67, 1);
}

/** Head rise per half-width: flat, segmental, round, then pointed. */
export function archRise(arch: number): number {
	return 0.4 * ramp(arch, 0, 0.33) + 0.6 * ramp(arch, 0.33, 0.67) + 0.24 * ramp(arch, 0.67, 1);
}

/**
 * Cuts the masonry above the spring line, the arched soffit, the pane fan and, at full relief,
 * the stone archivolt, all from one set of arch samples: `x, y` inside and `u, v` outside.
 */
export function archHead({ solid, glass, wall, params }: WallSite, opening: Opening): void {
	const { center, radius, spring, rise, top, depth, pane, trim } = opening;
	const segments = archSegments(solid.lod, wall.street, params.arch, rise);
	const carved = !solid.lod && trim > MIN_TRIM;
	const front = depth + (wall.street ? trim * 0.65 : FLAT_PROJECTION);
	let x0 = center - radius;
	let y0 = spring;
	let u0 = x0 - trim;
	for (let i = 1; i <= segments; i++) {
		const along = -Math.cos((i * Math.PI) / segments);
		const x1 = center + radius * along;
		const y1 = spring + rise * archHeight(along, params.arch);
		const u1 = center + (radius + trim) * along;
		const [v0, v1] = [y0 + trim, y1 + trim];
		solid.quad(Role.wall, x0, y0, depth, x1, y1, depth, x1, top, depth, x0, top, depth);
		solid.extrude(Role.trim, x0, y0, x1, y1, pane, depth);
		if (segments > 1) glass.quad(Role.glass, center, spring, pane, x1, y1, pane, x0, y0, pane);
		if (carved) solid.quad(Role.trim, x0, y0, front, x1, y1, front, u1, v1, front, u0, v0, front);
		if (carved && wall.street) {
			solid.extrude(Role.trim, x0, y0, x1, y1, depth, front);
			solid.extrude(Role.trim, u0, v0, u1, v1, front, depth);
		}
		x0 = x1;
		y0 = y1;
		u0 = u1;
	}
}

/** Street walls get finer heads, raised further for round and pointed arches. */
function archSegments(lod: number, street: boolean, arch: number, rise: number): number {
	if (rise < MIN_RISE) return 1;
	if (lod === 1) return street ? 4 : 2;
	if (!street) return 4;
	return arch > 0.56 ? 8 : 6;
}
