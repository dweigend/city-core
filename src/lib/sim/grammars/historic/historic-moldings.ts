/** Continuous wall moldings: plinth, belts, cornice, dentils, Lombard frieze and quoins. */

import { sweepProfile } from '../facade/corner-profile.ts';
import { MaterialRole as Role } from '../facade/facade-types.ts';
import { Face, type Surface } from '../facade/surface-frame.ts';
import type { HistoricParams } from './historic-params.ts';
import type { Wall } from './historic-topology.ts';

/** Cornice overhang in meters at `cornice = 1`. */
const CORNICE_REACH = 0.62;
/** Smallest swept section in meters. */
const MIN_SECTION = 0.005;
/** Smallest detail level that builds belts, dentils, frieze and quoins. */
const MIN_DETAIL = 0.015;
/** Smallest `cornice · detailLevel` that receives dentils. */
const MIN_DENTILS = 0.14;
/** Smallest frieze height in meters. */
const MIN_FRIEZE = 0.04;
/** Lombard arch pitch in meters and arch samples per pitch. */
const FRIEZE_PITCH = 0.85;
const FRIEZE_SAMPLES = 4;
/** Smallest `banding · detailLevel` that receives quoins. */
const MIN_QUOINS = 0.12;
/** Mortar joint between quoin stones in meters. */
const JOINT = 0.025;
/** Corbel faces: front, sides and bottom. */
const CORBEL = Face.front | Face.left | Face.right | Face.bottom;

/**
 * Emits the plinth and attic fields, the wall margins and every course of one wall. LOD 1 keeps
 * the base belt and cornice; LOD 2 keeps only the plinth and attic.
 *
 * @param surface - Opaque wall surface.
 * @param wall - Dressed wall.
 * @param params - Validated coordinates.
 */
export function moldings(surface: Surface, wall: Wall, params: Readonly<HistoricParams>): void {
	const { width, height, floors, margin } = wall;
	const base = floors[0].bottom;
	const top = floors[floors.length - 1].top;
	surface.panel(Role.plinth, 0, width, 0, base, 0);
	surface.panel(Role.wall, 0, width, top, height, 0);
	if (surface.lod === 2) return;
	surface.panel(Role.wall, 0, margin, base, top, 0);
	surface.panel(Role.wall, width - margin, width, base, top, 0);
	belt(surface, wall, base, 0.12, 0.09);
	const reach = params.cornice * CORNICE_REACH;
	if (reach > MIN_SECTION) {
		sweepProfile(surface, wall, Role.trim, [0, height - 0.31, reach, height - 0.15]);
		sweepProfile(surface, wall, Role.trim, [reach, height - 0.15, reach, height]);
		sweepProfile(surface, wall, Role.trim, [reach, height, 0, height]);
	}
	if (surface.lod || params.detailLevel < MIN_DETAIL) return;
	for (const floor of floors) {
		if (floor.index)
			belt(surface, wall, floor.bottom, params.banding * 0.16, params.banding * 0.19);
		if (params.craft > 0.2)
			belt(surface, wall, floor.top - 0.12, 0.1, params.craft * 0.13, Role.timber);
	}
	if (reach > MIN_SECTION) {
		belt(surface, wall, height - 0.09, 0.07, reach + 0.08);
		belt(surface, wall, height - 0.38, 0.06, reach * 0.52);
	}
	dentils(surface, wall, params);
	frieze(surface, wall);
	quoins(surface, wall, params);
}

/** Rectangular course of `rise` meters below `y`, projecting `reach` meters. */
function belt(
	surface: Surface,
	wall: Wall,
	y: number,
	rise: number,
	reach: number,
	role: Role = Role.trim
): void {
	if (rise < MIN_SECTION || reach < MIN_SECTION) return;
	sweepProfile(surface, wall, role, [0, y - rise, reach, y - rise]);
	sweepProfile(surface, wall, role, [reach, y - rise, reach, y]);
	sweepProfile(surface, wall, role, [reach, y, 0, y]);
}

/** Evenly spaced blocks below the cornice, denser on the primary wall. */
function dentils(surface: Surface, wall: Wall, params: Readonly<HistoricParams>): void {
	const weight = params.cornice * params.detailLevel;
	if (weight < MIN_DENTILS) return;
	const count = Math.ceil(wall.width * weight * (wall.primary ? 3.5 : 1.75));
	const pitch = wall.width / count;
	const y = wall.height - 0.2;
	for (let i = 0; i < count; i++) {
		const x = (i + 0.5) * pitch;
		surface.box(Role.trim, x - 0.085, x + 0.085, y - 0.34 * weight, y, 0, weight * 0.41, CORBEL);
	}
}

/** Corbel table of brick pilasters linked by quarter-sampled half-arches. */
function frieze(surface: Surface, wall: Wall): void {
	const rise = wall.frieze;
	if (rise < MIN_FRIEZE) return;
	const count = Math.ceil(wall.width / FRIEZE_PITCH);
	const pitch = wall.width / count;
	const y = wall.height - 0.54 - rise;
	for (let i = 0; i < count; i++) {
		const x = i * pitch;
		surface.box(Role.accent, x, x + 0.12, y, y + rise, 0, 0.18, CORBEL);
		for (let j = 0; j < FRIEZE_SAMPLES; j++) {
			const start = x + 0.06 + (j * pitch) / FRIEZE_SAMPLES;
			const y0 = y + rise * Math.sin((j * Math.PI) / FRIEZE_SAMPLES);
			const y1 = y + rise * Math.sin(((j + 1) * Math.PI) / FRIEZE_SAMPLES);
			surface.beam(Role.trim, start, y0, start + pitch / FRIEZE_SAMPLES, y1, 0.105, 0.19);
		}
	}
}

/** Alternating long and short corner stones; only the primary wall gets them in relief. */
function quoins(surface: Surface, wall: Wall, params: Readonly<HistoricParams>): void {
	const amount = params.banding * params.detailLevel;
	if (amount < MIN_QUOINS) return;
	const { width, height, margin, primary } = wall;
	const count = Math.ceil(height * amount * (primary ? 2.45 : 1.55));
	const step = (height - 0.36) / count;
	for (let i = 0; i < count; i++) {
		const span = margin * (i % 2 ? 0.65 : 1);
		const [bottom, top] = [i * step, i * step + step - JOINT];
		if (!primary) {
			surface.panel(Role.trim, 0, span, bottom, top, 0.018);
			surface.panel(Role.trim, width - span, width, bottom, top, 0.018);
			continue;
		}
		surface.box(Role.trim, 0, span, bottom, top, 0, amount * 0.15, Face.exposed);
		surface.box(Role.trim, width - span, width, bottom, top, 0, amount * 0.15, Face.exposed);
	}
}
