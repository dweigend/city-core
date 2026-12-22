/** Balconies and railings: one slab per selected bay, or one continuous gallery per floor. */

import { MaterialRole as Role } from '../facade/facade-types.ts';
import { Face, type Surface, UPRIGHT } from '../facade/surface-frame.ts';
import { ramp } from './historic-params.ts';
import type { Bay, Story, WallSite } from './historic-topology.ts';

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
/** Slab top above the story bottom and slab thickness in meters. */
const SLAB_LIFT = 0.24;
const SLAB = 0.15;
/** Handrail height in meters. */
const HANDRAIL = 0.055;
/** Detail levels from which primary walls get rail piers and consoles. */
const PIER_DETAIL = 0.62;
const CONSOLE_DETAIL = 0.45;
/** Slab console faces: every exposed face except the top hidden under the slab. */
const CONSOLE = Face.exposed ^ Face.top;
/** Rail pier faces: front, sides and back; the foot adds its top. */
export const PIER = UPRIGHT | Face.back;

/**
 * Emits the balcony of one bay and upper story, or the whole gallery from the central bay, on the
 * wall face at `wallDepth` meters (oriel front or `0`).
 */
export function balcony(site: WallSite, bay: Bay, floor: Story, wallDepth: number): void {
	const { solid, wall, params } = site;
	if (!params.balconies || params.balconyDepth < MIN_BALCONY || floor.index === 0) return;
	const spread = ramp(params.balconySpread, 0.67, 1);
	const gallery = spread === 1;
	const weight = balconyWeight(bay, floor, params.balconySpread);
	if ((gallery && bay.key !== 0) || weight * bay.fit < MIN_WEIGHT) return;
	const half = bay.width * (0.36 + 0.14 * spread) * bay.fit;
	const left = gallery ? wall.margin : bay.center - half;
	const right = gallery ? wall.width - wall.margin : bay.center + half;
	const projection = params.balconyDepth * weight;
	const front = wallDepth + 1.12 * projection;
	const base = gallery ? 0 : wallDepth;
	const bottom = floor.bottom + SLAB_LIFT;
	const height = 0.94 * ramp(projection, 0, 0.22);
	const depth = front - 0.035;
	const slabFaces = solid.lod ? Face.strip : Face.exposed;
	solid.box(Role.trim, left, right, bottom - SLAB, bottom, base, front, slabFaces);
	solid.panel(Role.metal, left, right, bottom + height - HANDRAIL, bottom + height, depth);
	if (solid.lod) {
		solid.panel(Role.metal, left, right, bottom, bottom + height * 0.45, depth);
		return;
	}
	const span = { left, right, bottom, height, depth };
	railing(solid, span, params.detailLevel, params.lattice);
	railReturns(site, span, base, projection);
}

/**
 * Flat bars and diamond tracery that stay legible down to subpixel widths. `detail` and `lattice`
 * in [0, 1] set the bar density and the tracery.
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
		surface.post(Role.metal, x, 0.018, bottom, bottom + height, depth + 0.002);
		if (i === count || detail * lattice < 0.5) continue;
		surface.beam(Role.metal, x, bottom + 0.09, x + pitch, top, 0.022, depth + 0.004);
		if (detail * lattice > 0.72 && street) {
			surface.beam(Role.metal, x + pitch, bottom + 0.09, x, top, 0.022, depth + 0.005);
		}
	}
}

/** Accent bay is always full; otherwise alternating bays fill first, then the rest. */
function balconyWeight(bay: Bay, floor: Story, spread: number): number {
	if (bay.key === 0 && floor.index === 1) return 1;
	const checker = (bay.key + floor.index) % 2 !== 0;
	return checker ? ramp(spread, 0, 0.33) : ramp(spread, 0.33, 0.67);
}

/** Handrail returns to the wall and, on the primary wall, stone rail piers and slab consoles. */
function railReturns(site: WallSite, span: RailSpan, base: number, projection: number): void {
	const { solid, wall, params } = site;
	const { left, right, bottom, height, depth } = span;
	const detail = wall.primary ? params.detailLevel : 0;
	const top = bottom + height;
	for (const x of [left, right]) {
		solid.block(Role.metal, x, 0.021, top - HANDRAIL, top, base, depth, Face.left | Face.right);
		if (detail > PIER_DETAIL) {
			const foot = bottom + SLAB;
			solid.block(Role.trim, x, 0.075, bottom, top - HANDRAIL, depth - 0.07, depth + 0.07, PIER);
			solid.block(Role.trim, x, 0.105, bottom, foot, depth - 0.09, depth + 0.09, PIER | Face.top);
		}
		if (detail <= CONSOLE_DETAIL) continue;
		const front = base + projection * 0.6;
		solid.block(Role.trim, x, 0.06, bottom - 0.35, bottom - SLAB, base, front, CONSOLE);
	}
}
