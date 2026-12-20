/** Portal entrance: paneled double door, brass handles and the stepped entry stair. */

import { MaterialRole as Role } from '../facade/facade-types.ts';
import { Face, type Surface } from '../facade/surface-frame.ts';
import type { Opening } from './historic-arch.ts';

/** Detail level from which door panels and handles appear. */
const PANEL_DETAIL = 0.15;
/** Maximum stair riser height in meters. */
const RISER = 0.18;
/** Tread depth per step in meters; the lowest step reaches furthest out. */
const TREAD = 0.24;
/** Raised panels per door leaf. */
const PANELS = 3;

/**
 * Builds the entry stair up to the door sill and, with enough detail, two paneled leaves with
 * handles. The leaf itself is part of the window opening.
 *
 * @param surface - Opaque wall surface.
 * @param opening - Measured door opening; the leaves span from `sill` to `spring`.
 * @param detail - Ornament density, in [0, 1].
 */
export function portalDoor(surface: Surface, opening: Opening, detail: number): void {
	stairs(surface, opening);
	if (detail < PANEL_DETAIL) return;
	const { center, radius, sill, depth } = opening;
	for (let side = -1; side <= 1; side += 2) {
		doorPanels(surface, opening, center + side * radius * 0.5);
		const handle = center + side * 0.09;
		surface.box(
			Role.trim,
			handle - 0.02,
			handle + 0.02,
			sill + 0.9,
			sill + 1.15,
			depth - 0.11,
			depth - 0.05
		);
	}
}

/** Three raised panels of one door leaf centered at `x`. */
function doorPanels(surface: Surface, opening: Opening, x: number): void {
	const { radius, sill, spring, depth } = opening;
	const half = radius * 0.4;
	for (let i = 0; i < PANELS; i++) {
		const bottom = sill + ((spring - sill) * i) / PANELS;
		const top = bottom + (spring - sill) / PANELS - 0.08;
		surface.box(Role.timber, x - half, x + half, bottom + 0.08, top, depth - 0.16, depth - 0.11);
	}
}

/** Steps from the ground to the door sill, each riser at most `RISER` high. */
function stairs(surface: Surface, opening: Opening): void {
	const { center, radius, sill, depth } = opening;
	const steps = Math.max(1, Math.ceil(sill / RISER));
	const [left, right] = [center - radius - 0.22, center + radius + 0.22];
	for (let i = 0; i < steps; i++) {
		const front = depth + 0.32 + (steps - 1 - i) * TREAD;
		const [bottom, top] = [(sill * i) / steps, (sill * (i + 1)) / steps];
		surface.box(Role.trim, left, right, bottom, top, depth, front, Face.exposed ^ Face.bottom);
	}
}
