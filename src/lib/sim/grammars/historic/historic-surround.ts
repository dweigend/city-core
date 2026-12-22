/** Stone window surrounds: jambs, sills, capitals, keystones and piano nobile pediments. */

import { MaterialRole as Role } from '../facade/facade-types.ts';
import { Face, UPRIGHT } from '../facade/surface-frame.ts';
import { FLAT_PROJECTION, MIN_TRIM, type Opening } from './historic-arch.ts';
import type { WallSite } from './historic-topology.ts';

/** Smallest surround width in meters and detail level that carry capitals and a keystone. */
const MIN_CARVED_TRIM = 0.045;
const CARVED_DETAIL = 0.42;
/** Detail level from which the piano nobile receives a pediment. */
const PEDIMENT_DETAIL = 0.65;
/** Index of the piano nobile story. */
const PIANO_NOBILE = 1;
/** Pediment tip clearance below the story top in meters. */
const PEDIMENT_CLEARANCE = 0.04;

/**
 * Dresses one opening with its stone surround; `opening.trim` sets every dimension. Side and court
 * walls get a flat version. The piano nobile and the story above it get head cornices.
 */
export function dressWindow(site: WallSite, opening: Opening, index: number): void {
	const { solid, wall, params } = site;
	const { center, radius, sill, spring, head, top, depth, trim } = opening;
	if (trim < MIN_TRIM) return;
	const left = center - radius - trim;
	const right = center + radius + trim;
	const high = spring + trim;
	const front = depth + trim * 1.65;
	const pediment = index === PIANO_NOBILE && params.detailLevel > PEDIMENT_DETAIL;
	const tip = top - PEDIMENT_CLEARANCE;
	if (!wall.street) {
		solid.panel(Role.trim, left, left + trim, sill, high, depth + FLAT_PROJECTION);
		solid.panel(Role.trim, right - trim, right, sill, high, depth + FLAT_PROJECTION);
		solid.box(Role.trim, left - trim, right + trim, sill - trim, sill, depth, front, Face.strip);
		if (pediment) solid.prism(Role.trim, left, right, head + trim, tip, depth, depth + trim);
		return;
	}
	const jamb = depth + trim * 0.65;
	solid.box(Role.trim, left, left + trim, sill, high, depth, jamb, UPRIGHT);
	solid.box(Role.trim, right - trim, right, sill, high, depth, jamb, UPRIGHT);
	solid.box(Role.trim, left - trim, right + trim, sill - trim, sill, depth, front);
	if (params.detailLevel < CARVED_DETAIL || trim < MIN_CARVED_TRIM) return;
	carvings(site, opening, index);
	if (index !== PIANO_NOBILE && index !== 2) return;
	const base = head + trim * 1.55;
	const [x0, x1, cap] = [left - trim, right + trim, base + trim * 0.6];
	solid.box(Role.trim, x0, x1, base, cap, depth, depth + trim * 1.7, Face.strip);
	if (pediment) solid.prism(Role.trim, x0, x1, cap, tip, depth, depth + trim * 1.3);
}

/** Impost blocks where the jambs meet the arch spring, and the keystone. */
function carvings({ solid }: WallSite, opening: Opening, index: number): void {
	const { center, radius, spring, head, depth, trim } = opening;
	const [low, high, front] = [spring - trim * 0.45, spring + trim * 0.45, depth + trim * 1.5];
	if (index < 3) {
		const left = center - radius - trim + trim * 0.5;
		const right = center + radius + trim - trim * 0.5;
		solid.block(Role.trim, left, trim * 0.85, low, high, depth, front);
		solid.block(Role.trim, right, trim * 0.85, low, high, depth, front);
	}
	const crown = head + trim * 1.5;
	solid.block(Role.trim, center, trim * 0.77, head - 0.04, crown, depth, depth + trim * 1.15);
}
