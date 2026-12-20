/** Per-bay wall relief: oriel projections, giant-order pilasters and basement lights. */

import { MaterialRole as Role } from '../facade/facade-types.ts';
import { Face, type Surface } from '../facade/surface-frame.ts';
import type { Bay, Wall } from './historic-topology.ts';

/** Minimum giant-order recess in meters before pilasters appear. */
const MIN_ORDER_DEPTH = 0.02;
/** Minimum oriel depth in meters before the projection is built. */
const MIN_ORIEL_DEPTH = 0.002;

/** Builds the oriel box and, at full relief, the flanking pilasters of one bay. */
export function bayProjection(surface: Surface, wall: Wall, bay: Bay): void {
	const { left, right, oriel, order } = bay;
	if (oriel.depth > MIN_ORIEL_DEPTH) {
		const mask = Face.exposed ^ Face.front;
		surface.box(Role.wall, left, right, oriel.bottom, oriel.top, 0, oriel.depth, mask);
	}
	if (order.depth > MIN_ORDER_DEPTH) pilasters(surface, wall, bay, order.depth);
}

/** Basement lights sit above the stone plinth at the foot of the primary facade. */
export function basementLights(surface: Surface, glass: Surface, bay: Bay, base: number): void {
	if (bay.portal || bay.fit < 0.7 || base < 0.5) return;
	for (let side = -1; side <= 1; side += 2) {
		const center = bay.center + side * bay.width * 0.24;
		const half = bay.width * 0.13;
		const [bottom, top] = [base * 0.31, base * 0.74];
		surface.panel(
			Role.trim,
			center - half - 0.05,
			center + half + 0.05,
			base * 0.26,
			base * 0.79,
			0.012
		);
		glass.panel(Role.glass, center - half, center + half, bottom, top, 0.02);
		surface.panel(Role.timber, center - 0.02, center + 0.02, bottom, top, 0.03);
	}
}

/** Two accent pilasters spanning from the first upper story to below the cornice. */
function pilasters(surface: Surface, wall: Wall, bay: Bay, depth: number): void {
	const floor = wall.floors[1];
	if (!floor || surface.lod) return;
	const span = Math.min(bay.width * 0.1, depth * 0.9);
	const [left, right] = [bay.center - bay.width / 2, bay.center + bay.width / 2];
	const top = wall.height - 0.44;
	const mask = Face.front | Face.left | Face.right;
	surface.box(Role.accent, left, left + span, floor.bottom, top, 0, depth, mask);
	surface.box(Role.accent, right - span, right, floor.bottom, top, 0, depth, mask);
}
