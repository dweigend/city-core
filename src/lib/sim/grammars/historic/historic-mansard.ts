/** Mansard dressing: iron cresting along the mansard top and one dormer per bay. */

import { MaterialRole as Role } from '../facade/facade-types.ts';
import { Face, UPRIGHT } from '../facade/surface-frame.ts';
import { railing } from './historic-balcony.ts';
import { ramp } from './historic-params.ts';
import type { Bay, WallSite } from './historic-topology.ts';

/** Blended roof form of one crowned wall; weights in [0, 1], lengths in meters. */
export interface Roof {
	/** Wall top where the mansard starts. */
	readonly base: number;
	/** Mansard top, `base` without a mansard. */
	readonly eave: number;
	/** Open parapet weight. */
	readonly open: number;
	/** Mansard weight. */
	readonly mansard: number;
	/** Pitched-roof weight. */
	readonly pitch: number;
	/** Horizontal mansard inset behind the wall plane. */
	readonly inset: number;
}

/** Smallest dormer exposure; below it the parapet still hides the dormer sill. */
const MIN_EXPOSURE = 0.02;
/** Smallest cresting weight and dormer scale that are built. */
const MIN_CRESTING = 0.05;
const MIN_DORMER = 0.05;
/** Detail level from which dormers get a central mullion. */
const MULLION_DETAIL = 0.25;

/** Adds cresting and dormers once the mansard has outgrown the parapet; returns the dormers. */
export function mansardDressing(site: WallSite, roof: Roof): number {
	// Let the parapet recede below the dormer sill before the cheeks emerge.
	const exposure = ramp(roof.mansard, 0.68, 0.96);
	if (exposure < MIN_EXPOSURE) return 0;
	cresting(site, roof);
	let count = 0;
	for (const bay of site.wall.bays) {
		const scale = roof.mansard * bay.fit * exposure;
		if (scale < MIN_DORMER) continue;
		dormer(site, bay, roof, scale);
		count++;
	}
	return count;
}

/** Iron comb along the mansard top, strongest for latticed, detailed facades. */
function cresting({ solid, wall, params }: WallSite, roof: Roof): void {
	const { inset, eave: bottom, mansard } = roof;
	const comb = mansard * ramp(params.lattice, 0.55, 0.95) * params.detailLevel;
	if (solid.lod || comb <= MIN_CRESTING) return;
	const [left, right] = [inset, wall.width - inset];
	const height = 0.62 * comb;
	railing(solid, { left, right, bottom, height, depth: -inset }, params.detailLevel, 1);
	solid.panel(Role.metal, left, right, bottom + height - 0.04, bottom + height, -inset);
}

/** Glazed dormer with cheeks, sill and gabled roof; LOD 1 reduces it to a box and roof. */
function dormer({ solid, glass, params }: WallSite, bay: Bay, roof: Roof, scale: number): void {
	const x = bay.center;
	const half = Math.min(0.57, bay.width * 0.24) * scale;
	const low = roof.base + 0.43 * roof.mansard;
	const high = low + 1.26 * scale;
	const cheek = 0.095 * scale;
	const front = 0.17 * scale;
	const back = -roof.inset - 0.02 * scale;
	const ridge = high + 0.39 * scale;
	glass.post(Role.glass, x, half, low, high, 0.023 * scale);
	if (solid.lod) {
		solid.block(Role.trim, x, half, low, high, back, front, Face.left | Face.right);
		solid.prism(Role.roof, x - half, x + half, high, ridge, back, front);
		return;
	}
	const [left, right] = [x - half - cheek, x + half + cheek];
	solid.box(Role.trim, left, x - half, low, high, back, front, UPRIGHT);
	solid.box(Role.trim, x + half, right, low, high, back, front, UPRIGHT);
	if (params.detailLevel > MULLION_DETAIL) {
		solid.post(Role.timber, x, cheek * 0.22, low, high, 0.06 * scale);
	}
	solid.box(Role.trim, left, right, low - cheek, low, back, front);
	const eave = front + 0.06 * scale;
	solid.prism(Role.roof, left, right, high, ridge, back, eave, UPRIGHT | Face.bottom);
}
