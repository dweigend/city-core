/** Mansard dressing: iron cresting along the mansard top and one dormer per bay. */

import { MaterialRole as Role } from '../facade/facade-types.ts';
import { Face, type Surface } from '../facade/surface-frame.ts';
import { railing } from './historic-balcony.ts';
import { type HistoricParams, ramp } from './historic-params.ts';
import type { Bay, Wall } from './historic-topology.ts';

/** Blended roof form of one crowned wall; weights in [0, 1], lengths in meters. */
export interface Roof {
	/** Wall top where the roof starts. */
	readonly base: number;
	/** Open parapet weight. */
	readonly open: number;
	/** Mansard weight. */
	readonly mansard: number;
	/** Pitched-roof weight. */
	readonly pitch: number;
	/** Horizontal mansard inset behind the wall plane. */
	readonly inset: number;
	/** Mansard rise above `base`. */
	readonly rise: number;
}

/** Smallest dormer exposure; below it the parapet still hides the dormer sill. */
const MIN_EXPOSURE = 0.02;
/** Smallest cresting weight that is built. */
const MIN_CRESTING = 0.05;
/** Smallest dormer scale that is built. */
const MIN_DORMER = 0.05;
/** Detail level from which dormers get a central mullion. */
const MULLION_DETAIL = 0.25;
/** Cheek faces: front and both sides; reduced cheeks show only their sides. */
const CHEEK = Face.front | Face.left | Face.right;
const REDUCED_CHEEK = Face.left | Face.right;
/** Dormer roof faces: front, sides and bottom. */
const DORMER_ROOF = CHEEK | Face.bottom;

/**
 * Adds cresting and dormers once the mansard has grown past the parapet.
 *
 * @param surface - Opaque wall surface.
 * @param glass - Glazing surface of the same wall.
 * @param wall - Crowned exposed wall.
 * @param roof - Blended roof form.
 * @param params - Validated coordinates.
 * @returns Number of dormers emitted.
 */
export function mansardDressing(
	surface: Surface,
	glass: Surface,
	wall: Wall,
	roof: Roof,
	params: Readonly<HistoricParams>
): number {
	// Let the parapet recede below the dormer sill before the cheeks emerge.
	const exposure = ramp(roof.mansard, 0.68, 0.96);
	if (exposure < MIN_EXPOSURE) return 0;
	cresting(surface, wall, roof, params);
	let count = 0;
	for (const bay of wall.bays) {
		const scale = roof.mansard * bay.fit * exposure;
		if (scale < MIN_DORMER) continue;
		dormer(surface, glass, bay, roof, scale, params.detailLevel);
		count++;
	}
	return count;
}

/** Iron comb along the mansard top, strongest for latticed, detailed facades. */
function cresting(
	surface: Surface,
	wall: Wall,
	roof: Roof,
	params: Readonly<HistoricParams>
): void {
	const detail = params.detailLevel;
	const comb = roof.mansard * ramp(params.lattice, 0.55, 0.95) * detail;
	if (surface.lod || comb <= MIN_CRESTING) return;
	const { inset } = roof;
	const [left, right] = [inset, wall.width - inset];
	const bottom = roof.base + roof.rise;
	const height = 0.62 * comb;
	railing(surface, { left, right, bottom, height, depth: -inset }, detail, 1);
	surface.panel(Role.metal, left, right, bottom + height - 0.04, bottom + height, -inset);
}

/** Glazed dormer with cheeks, sill and gabled roof; LOD 1 reduces it to a box and roof. */
function dormer(
	surface: Surface,
	glass: Surface,
	bay: Bay,
	roof: Roof,
	scale: number,
	detail: number
): void {
	const x = bay.center;
	const half = Math.min(0.57, bay.width * 0.24) * scale;
	const low = roof.base + 0.43 * roof.mansard;
	const high = low + 1.26 * scale;
	const cheek = 0.095 * scale;
	const front = 0.17 * scale;
	const back = -roof.inset - 0.02 * scale;
	const ridge = high + 0.39 * scale;
	glass.panel(Role.glass, x - half, x + half, low, high, 0.023 * scale);
	if (surface.lod) {
		surface.box(Role.trim, x - half, x + half, low, high, back, front, REDUCED_CHEEK);
		surface.prism(Role.roof, x - half, x + half, high, ridge, back, front);
		return;
	}
	const [left, right] = [x - half - cheek, x + half + cheek];
	surface.box(Role.trim, left, x - half, low, high, back, front, CHEEK);
	surface.box(Role.trim, x + half, right, low, high, back, front, CHEEK);
	if (detail > MULLION_DETAIL) {
		surface.panel(Role.timber, x - cheek * 0.22, x + cheek * 0.22, low, high, 0.06 * scale);
	}
	surface.box(Role.trim, left, right, low - cheek, low, back, front);
	surface.prism(Role.roof, left, right, high, ridge, back, front + 0.06 * scale, DORMER_ROOF);
}
