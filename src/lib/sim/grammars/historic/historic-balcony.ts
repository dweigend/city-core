/** Balconies and railings: one slab per selected bay, or one continuous gallery per floor. */

import { MaterialRole as Role } from '../facade/facade-types.ts';
import { Face, type Surface } from '../facade/surface-frame.ts';
import { type HistoricParams, ramp } from './historic-params.ts';
import type { Bay, Story, Wall } from './historic-topology.ts';

/** Horizontal extent of a railing in wall-local meters. */
export interface RailSpan {
	readonly left: number;
	readonly right: number;
	/** Height of the railing foot. */
	readonly bottom: number;
	/** Railing height above `bottom`. */
	readonly height: number;
	/** Depth of the railing plane. */
	readonly depth: number;
}

/** Smallest balcony coordinate that builds anything. */
const MIN_BALCONY = 0.01;
/** Smallest `weight · fit` of a bay that still receives a balcony. */
const MIN_WEIGHT = 0.12;
/** Slab top above the story bottom in meters. */
const SLAB_LIFT = 0.24;
/** Slab thickness in meters. */
const SLAB = 0.15;
/** Handrail height in meters. */
const HANDRAIL = 0.055;
/** Detail levels from which primary walls get rail piers and consoles. */
const PIER_DETAIL = 0.62;
const CONSOLE_DETAIL = 0.45;
/** Rail pier faces: front, sides and back; the foot adds its top. */
const PIER = Face.front | Face.left | Face.right | Face.back;
const PIER_FOOT = PIER | Face.top;
/** Handrail return faces: both sides only. */
const SIDES = Face.left | Face.right;
/** Slab console faces: every exposed face except the top hidden under the slab. */
const CONSOLE = Face.exposed ^ Face.top;

/**
 * Emits the balcony of one bay and story, or the whole gallery from the central bay.
 *
 * @param surface - Opaque wall surface.
 * @param wall - Wall carrying the balcony.
 * @param bay - Bay whose cell may receive a balcony.
 * @param floor - Story above the ground floor.
 * @param params - Validated coordinates.
 * @param orielDepth - Wall face depth of the cell in meters (oriel front or `0`).
 */
export function balcony(
	surface: Surface,
	wall: Wall,
	bay: Bay,
	floor: Story,
	params: Readonly<HistoricParams>,
	orielDepth: number
): void {
	if (!params.balconiesEnabled || params.balcony < MIN_BALCONY || floor.index === 0) return;
	const gallery = ramp(params.balconyDistribution, 0.67, 1);
	if (gallery === 1 && bay.key !== 0) return;
	const weight = balconyWeight(bay, floor, params.balconyDistribution);
	if (weight * bay.fit < MIN_WEIGHT) return;
	const half = bay.width * (0.36 + 0.14 * gallery) * bay.fit;
	const left = gallery === 1 ? wall.margin : bay.center - half;
	const right = gallery === 1 ? wall.width - wall.margin : bay.center + half;
	const projection = params.balcony * weight;
	const front = orielDepth + 1.12 * projection;
	const base = gallery === 1 ? 0 : orielDepth;
	const bottom = floor.bottom + SLAB_LIFT;
	const height = 0.94 * ramp(projection, 0, 0.22);
	const slabFaces = surface.lod ? Face.strip : Face.exposed;
	surface.box(Role.trim, left, right, bottom - SLAB, bottom, base, front, slabFaces);
	const span = { left, right, bottom, height, depth: front - 0.035 };
	surface.panel(Role.metal, left, right, bottom + height - HANDRAIL, bottom + height, span.depth);
	if (surface.lod) {
		surface.panel(Role.metal, left, right, bottom, bottom + height * 0.45, span.depth);
		return;
	}
	railing(surface, span, params.detailLevel, params.lattice);
	railReturns(surface, wall, params, span, base, projection);
}

/**
 * Flat bars and diamond tracery that stay legible down to subpixel widths.
 *
 * @param surface - Opaque wall surface.
 * @param span - Railing extent.
 * @param detail - Ornament density, in [0, 1].
 * @param lattice - Railing porosity and tracery, in [0, 1].
 */
export function railing(surface: Surface, span: RailSpan, detail: number, lattice: number): void {
	const { left, right, bottom, height, depth } = span;
	if (height < 0.01 || right - left < 0.01) return;
	const street = surface.scope.context.edgeRole === 'street';
	const count = Math.max(1, Math.ceil((right - left) * (1 + detail * (street ? 2.7 : 1.6))));
	const pitch = (right - left) / count;
	const top = bottom + height - HANDRAIL;
	surface.panel(Role.metal, left, right, bottom + 0.05, bottom + 0.09, depth);
	for (let i = 0; i <= count; i++) {
		const x = left + i * pitch;
		surface.panel(Role.metal, x - 0.018, x + 0.018, bottom, bottom + height, depth + 0.002);
		if (i === count || detail * lattice < 0.5) continue;
		surface.beam(Role.metal, x, bottom + 0.09, x + pitch, top, 0.022, depth + 0.004);
		if (detail * lattice > 0.72 && street) {
			surface.beam(Role.metal, x + pitch, bottom + 0.09, x, top, 0.022, depth + 0.005);
		}
	}
}

/** Accent bay is always full; otherwise alternating bays fill first, then the rest. */
function balconyWeight(bay: Bay, floor: Story, distribution: number): number {
	if (bay.key === 0 && floor.index === 1) return 1;
	const checker = (bay.key + floor.index) % 2 !== 0;
	return checker ? ramp(distribution, 0, 0.33) : ramp(distribution, 0.33, 0.67);
}

/** Handrail returns to the wall and, on the primary wall, rail piers and slab consoles. */
function railReturns(
	surface: Surface,
	wall: Wall,
	params: Readonly<HistoricParams>,
	span: RailSpan,
	base: number,
	projection: number
): void {
	const detail = wall.primary ? params.detailLevel : 0;
	const top = span.bottom + span.height;
	for (const x of [span.left, span.right]) {
		surface.box(Role.metal, x - 0.021, x + 0.021, top - HANDRAIL, top, base, span.depth, SIDES);
		if (detail > PIER_DETAIL) railPier(surface, x, span);
		if (detail <= CONSOLE_DETAIL) continue;
		const front = base + projection * 0.6;
		surface.box(
			Role.trim,
			x - 0.06,
			x + 0.06,
			span.bottom - 0.35,
			span.bottom - SLAB,
			base,
			front,
			CONSOLE
		);
	}
}

/** Stone pier under the handrail end, standing on a wider foot. */
function railPier(surface: Surface, x: number, span: RailSpan): void {
	const { bottom, depth } = span;
	const top = bottom + span.height - HANDRAIL;
	surface.box(Role.trim, x - 0.075, x + 0.075, bottom, top, depth - 0.07, depth + 0.07, PIER);
	const foot = bottom + SLAB;
	surface.box(Role.trim, x - 0.105, x + 0.105, bottom, foot, depth - 0.09, depth + 0.09, PIER_FOOT);
}
