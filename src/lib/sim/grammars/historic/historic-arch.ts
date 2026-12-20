/** Shared arch head: the normalized profile, the measured opening and the segmented head. */

import { MaterialRole as Role } from '../facade/facade-types.ts';
import type { Surface } from '../facade/surface-frame.ts';
import { ramp } from './historic-params.ts';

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

/** Circle radius and center offset of the segmental head, in half-widths. */
const SEGMENT_RADIUS = 1.45;
const SEGMENT_CENTER = 1.05;
/** Normalized rise of the segmental head. */
const SEGMENT_RISE = 0.4;
/** Smallest surround width in meters that receives an archivolt. */
const MIN_TRIM = 0.01;
/** Smallest rise in meters that is still segmented. */
const MIN_RISE = 0.003;
/** Archivolt offset of side and court walls in meters. */
const FLAT_ARCHIVOLT = 0.018;

/**
 * Samples the shared head profile, blending segmental, round and pointed arches.
 *
 * @param x - Normalized position across the opening, in [-1, 1].
 * @param arch - Arch coordinate, in [0, 1].
 * @returns Normalized height in [0, 1] above the spring line.
 */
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
 * the stone archivolt, all from one set of arch samples.
 */
export function archHead(surface: Surface, glass: Surface, arch: number, opening: Opening): void {
	const { center, radius, spring, rise, top, depth, pane, trim } = opening;
	const street = surface.scope.context.edgeRole === 'street';
	const segments = archSegments(surface.lod, street, arch, rise);
	const segment: ArchSegment = {
		x0: center - radius,
		y0: spring,
		x1: 0,
		y1: 0,
		outer0: center - radius - trim
	};
	for (let i = 1; i <= segments; i++) {
		const along = -Math.cos((i * Math.PI) / segments);
		segment.x1 = center + radius * along;
		segment.y1 = spring + rise * archHeight(along, arch);
		const outer1 = center + (radius + trim) * along;
		const { x0, y0, x1, y1 } = segment;
		surface.quad(Role.wall, x0, y0, depth, x1, y1, depth, x1, top, depth, x0, top, depth);
		surface.quad(Role.trim, x0, y0, pane, x1, y1, pane, x1, y1, depth, x0, y0, depth);
		if (segments > 1) glass.quad(Role.glass, center, spring, pane, x1, y1, pane, x0, y0, pane);
		if (!surface.lod && trim > MIN_TRIM) archivolt(surface, opening, street, segment, outer1);
		segment.x0 = x1;
		segment.y0 = y1;
		segment.outer0 = outer1;
	}
}

/** One arch step from `(x0, y0)` to `(x1, y1)`; `outer0` is the archivolt edge at `x0`. */
interface ArchSegment {
	x0: number;
	y0: number;
	x1: number;
	y1: number;
	outer0: number;
}

/** Street walls get finer heads, raised further for round and pointed arches. */
function archSegments(lod: number, street: boolean, arch: number, rise: number): number {
	if (rise < MIN_RISE) return 1;
	if (lod === 1) return street ? 4 : 2;
	if (!street) return 4;
	return arch > 0.56 ? 8 : 6;
}

/** Archivolt face of one step; street walls add its soffit and outer return. */
function archivolt(
	surface: Surface,
	opening: Opening,
	street: boolean,
	segment: Readonly<ArchSegment>,
	outer1: number
): void {
	const { depth, trim } = opening;
	const { x0, y0, x1, y1, outer0 } = segment;
	const front = depth + (street ? trim * 0.65 : FLAT_ARCHIVOLT);
	const [high0, high1] = [y0 + trim, y1 + trim];
	surface.quad(Role.trim, x0, y0, front, x1, y1, front, outer1, high1, front, outer0, high0, front);
	if (!street) return;
	surface.quad(Role.trim, x0, y0, depth, x1, y1, depth, x1, y1, front, x0, y0, front);
	surface.quad(
		Role.trim,
		outer0,
		high0,
		front,
		outer1,
		high1,
		front,
		outer1,
		high1,
		depth,
		outer0,
		high0,
		depth
	);
}
