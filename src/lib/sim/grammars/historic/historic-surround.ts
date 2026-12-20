/** Stone window surrounds: jambs, sills, capitals, keystones and piano nobile pediments. */

import { MaterialRole as Role } from '../facade/facade-types.ts';
import { Face, type Surface } from '../facade/surface-frame.ts';
import type { Opening } from './historic-arch.ts';
import type { HistoricParams } from './historic-params.ts';

/** Smallest surround width in meters that is built at all. */
const MIN_TRIM = 0.01;
/** Smallest surround width in meters that carries capitals and a keystone. */
const MIN_CARVED_TRIM = 0.045;
/** Detail level from which capitals and keystones appear. */
const CARVED_DETAIL = 0.42;
/** Detail level from which the piano nobile receives a pediment. */
const PEDIMENT_DETAIL = 0.65;
/** Index of the piano nobile story. */
const PIANO_NOBILE = 1;
/** Projection of flat side-wall surrounds in meters. */
const FLAT_PROJECTION = 0.018;
/** Pediment tip clearance below the story top in meters. */
const PEDIMENT_CLEARANCE = 0.04;
/** Jamb faces: front and both sides. */
const JAMB = Face.front | Face.left | Face.right;

/**
 * Dresses one opening with its stone surround; side and court walls get a flat version.
 *
 * @param surface - Opaque wall surface.
 * @param params - Validated coordinates.
 * @param opening - Measured opening; its `trim` sets every surround dimension.
 * @param index - Story index; the piano nobile and the story above get head cornices.
 */
export function dressWindow(
	surface: Surface,
	params: Readonly<HistoricParams>,
	opening: Opening,
	index: number
): void {
	if (opening.trim < MIN_TRIM) return;
	if (surface.scope.context.edgeRole !== 'street') {
		flatSurround(surface, params, opening, index);
		return;
	}
	const { center, radius, sill, spring, depth, trim } = opening;
	const left = center - radius - trim;
	const right = center + radius + trim;
	surface.box(Role.trim, left, left + trim, sill, spring + trim, depth, depth + trim * 0.65, JAMB);
	surface.box(
		Role.trim,
		right - trim,
		right,
		sill,
		spring + trim,
		depth,
		depth + trim * 0.65,
		JAMB
	);
	surface.box(Role.trim, left - trim, right + trim, sill - trim, sill, depth, depth + trim * 1.65);
	if (params.detailLevel < CARVED_DETAIL || trim < MIN_CARVED_TRIM) return;
	if (index < 3) {
		capital(surface, left + trim * 0.5, spring, depth, trim);
		capital(surface, right - trim * 0.5, spring, depth, trim);
	}
	const keystone = trim * 0.77;
	const keyTop = opening.head + trim * 1.5;
	surface.box(
		Role.trim,
		center - keystone,
		center + keystone,
		opening.head - 0.04,
		keyTop,
		depth,
		depth + trim * 1.15
	);
	if (index === PIANO_NOBILE || index === 2) headCornice(surface, params, opening, index);
}

/** Flat jambs, a sill strip and a shallow pediment on side and court walls. */
function flatSurround(
	surface: Surface,
	params: Readonly<HistoricParams>,
	opening: Opening,
	index: number
): void {
	const { center, radius, sill, spring, head, top, depth, trim } = opening;
	const left = center - radius - trim;
	const right = center + radius + trim;
	surface.panel(Role.trim, left, left + trim, sill, spring + trim, depth + FLAT_PROJECTION);
	surface.panel(Role.trim, right - trim, right, sill, spring + trim, depth + FLAT_PROJECTION);
	const sillDepth = depth + trim * 1.65;
	surface.box(
		Role.trim,
		left - trim,
		right + trim,
		sill - trim,
		sill,
		depth,
		sillDepth,
		Face.strip
	);
	if (index !== PIANO_NOBILE || params.detailLevel <= PEDIMENT_DETAIL) return;
	surface.prism(Role.trim, left, right, head + trim, top - PEDIMENT_CLEARANCE, depth, depth + trim);
}

/** Cornice strip above the head and, on the piano nobile, a triangular pediment. */
function headCornice(
	surface: Surface,
	params: Readonly<HistoricParams>,
	opening: Opening,
	index: number
): void {
	const { center, radius, head, top, depth, trim } = opening;
	const left = center - radius - trim - trim;
	const right = center + radius + trim + trim;
	const base = head + trim * 1.55;
	surface.box(
		Role.trim,
		left,
		right,
		base,
		base + trim * 0.6,
		depth,
		depth + trim * 1.7,
		Face.strip
	);
	if (index !== PIANO_NOBILE || params.detailLevel <= PEDIMENT_DETAIL) return;
	const tip = top - PEDIMENT_CLEARANCE;
	surface.prism(Role.trim, left, right, base + trim * 0.6, tip, depth, depth + trim * 1.3);
}

/** Impost block where the jamb meets the arch spring. */
function capital(surface: Surface, x: number, spring: number, depth: number, trim: number): void {
	const half = trim * 0.85;
	const rise = trim * 0.45;
	surface.box(
		Role.trim,
		x - half,
		x + half,
		spring - rise,
		spring + rise,
		depth,
		depth + trim * 1.5
	);
}
