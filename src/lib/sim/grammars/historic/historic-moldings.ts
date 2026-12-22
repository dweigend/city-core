/** Wall relief: plinth, belts, cornice, dentils, frieze, quoins and the projections of each bay. */

import { sweepProfile } from '../facade/corner-profile.ts';
import { MaterialRole as Role } from '../facade/facade-types.ts';
import { Face, UPRIGHT } from '../facade/surface-frame.ts';
import type { Bay, WallSite } from './historic-topology.ts';

/** Cornice overhang in meters at `cornice = 1`. */
const CORNICE_REACH = 0.62;
/** Smallest swept section in meters. */
const MIN_SECTION = 0.005;
/** Smallest detail level that builds belts, dentils, frieze and quoins. */
const MIN_DETAIL = 0.015;
/** Smallest `cornice` and `banding`, times `detailLevel`, that receive dentils and quoins. */
const MIN_DENTILS = 0.14;
const MIN_QUOINS = 0.12;
/** Smallest frieze height, Lombard arch pitch in meters and arch samples per pitch. */
const MIN_FRIEZE = 0.04;
const FRIEZE_PITCH = 0.85;
const FRIEZE_SAMPLES = 4;
/** Mortar joint between quoin stones in meters. */
const JOINT = 0.025;
/** Corbel faces: front, sides and bottom. */
const CORBEL = UPRIGHT | Face.bottom;
/** Smallest giant-order recess and oriel depth in meters that are built. */
const MIN_ORDER_DEPTH = 0.02;
const MIN_ORIEL_DEPTH = 0.002;

/**
 * Emits the plinth and attic fields, the wall margins and every course of one wall. LOD 1 keeps
 * only the base belt and cornice of the courses.
 */
export function moldings(site: WallSite): void {
	const { solid, wall, params } = site;
	const { width, height, floors, margin } = wall;
	const base = floors[0].bottom;
	const top = floors[floors.length - 1].top;
	solid.panel(Role.plinth, 0, width, 0, base, 0);
	solid.panel(Role.wall, 0, width, top, height, 0);
	solid.panel(Role.wall, 0, margin, base, top, 0);
	solid.panel(Role.wall, width - margin, width, base, top, 0);
	belt(site, base, 0.12, 0.09);
	const reach = params.cornice * CORNICE_REACH;
	if (reach > MIN_SECTION) {
		sweepProfile(solid, wall, Role.trim, [0, height - 0.31, reach, height - 0.15]);
		sweepProfile(solid, wall, Role.trim, [reach, height - 0.15, reach, height]);
		sweepProfile(solid, wall, Role.trim, [reach, height, 0, height]);
	}
	if (solid.lod || params.detailLevel < MIN_DETAIL) return;
	for (const floor of floors) {
		if (floor.index) belt(site, floor.bottom, params.banding * 0.16, params.banding * 0.19);
		if (params.craft > 0.2) belt(site, floor.top - 0.12, 0.1, params.craft * 0.13, Role.timber);
	}
	if (reach > MIN_SECTION) {
		belt(site, height - 0.09, 0.07, reach + 0.08);
		belt(site, height - 0.38, 0.06, reach * 0.52);
	}
	dentils(site);
	frieze(site);
	quoins(site);
}

/** Builds the oriel box and, at full relief, two flanking giant-order pilasters of one bay. */
export function bayProjection({ solid, wall }: WallSite, bay: Bay): void {
	const { left, right, center, width, oriel, orderDepth: depth } = bay;
	if (oriel.depth > MIN_ORIEL_DEPTH) {
		const mask = Face.exposed ^ Face.front;
		solid.box(Role.wall, left, right, oriel.bottom, oriel.top, 0, oriel.depth, mask);
	}
	const floor = wall.floors[1];
	if (depth <= MIN_ORDER_DEPTH || !floor || solid.lod) return;
	const span = Math.min(width * 0.1, depth * 0.9);
	const [start, end] = [center - width / 2, center + width / 2];
	const top = wall.height - 0.44;
	solid.box(Role.accent, start, start + span, floor.bottom, top, 0, depth, UPRIGHT);
	solid.box(Role.accent, end - span, end, floor.bottom, top, 0, depth, UPRIGHT);
}

/** Basement lights sit above the stone plinth at the foot of the primary facade. */
export function basementLights({ solid, glass, wall }: WallSite, bay: Bay): void {
	const base = wall.floors[0].bottom;
	if (bay.portal || bay.fit < 0.7 || base < 0.5) return;
	const half = bay.width * 0.13;
	const [bottom, top] = [base * 0.31, base * 0.74];
	for (let side = -1; side <= 1; side += 2) {
		const x = bay.center + side * bay.width * 0.24;
		const [left, right] = [x - half - 0.05, x + half + 0.05];
		solid.panel(Role.trim, left, right, base * 0.26, base * 0.79, 0.012);
		glass.post(Role.glass, x, half, bottom, top, 0.02);
		solid.post(Role.timber, x, 0.02, bottom, top, 0.03);
	}
}

/** Rectangular course of `rise` meters below `y`, projecting `reach` meters. */
function belt(
	{ solid, wall }: WallSite,
	y: number,
	rise: number,
	reach: number,
	role: Role = Role.trim
): void {
	if (rise < MIN_SECTION || reach < MIN_SECTION) return;
	sweepProfile(solid, wall, role, [0, y - rise, reach, y - rise]);
	sweepProfile(solid, wall, role, [reach, y - rise, reach, y]);
	sweepProfile(solid, wall, role, [reach, y, 0, y]);
}

/** Evenly spaced blocks below the cornice, denser on the primary wall. */
function dentils({ solid, wall, params }: WallSite): void {
	const weight = params.cornice * params.detailLevel;
	if (weight < MIN_DENTILS) return;
	const count = Math.ceil(wall.width * weight * (wall.primary ? 3.5 : 1.75));
	const pitch = wall.width / count;
	const y = wall.height - 0.2;
	for (let i = 0; i < count; i++) {
		const x = (i + 0.5) * pitch;
		solid.block(Role.trim, x, 0.085, y - 0.34 * weight, y, 0, weight * 0.41, CORBEL);
	}
}

/** Corbel table of brick pilasters linked by quarter-sampled half-arches. */
function frieze({ solid, wall }: WallSite): void {
	const rise = wall.frieze;
	if (rise < MIN_FRIEZE) return;
	const count = Math.ceil(wall.width / FRIEZE_PITCH);
	const pitch = wall.width / count;
	const y = wall.height - 0.54 - rise;
	for (let i = 0; i < count; i++) {
		const x = i * pitch;
		solid.box(Role.accent, x, x + 0.12, y, y + rise, 0, 0.18, CORBEL);
		for (let j = 0; j < FRIEZE_SAMPLES; j++) {
			const start = x + 0.06 + (j * pitch) / FRIEZE_SAMPLES;
			const y0 = y + rise * Math.sin((j * Math.PI) / FRIEZE_SAMPLES);
			const y1 = y + rise * Math.sin(((j + 1) * Math.PI) / FRIEZE_SAMPLES);
			solid.beam(Role.trim, start, y0, start + pitch / FRIEZE_SAMPLES, y1, 0.105, 0.19);
		}
	}
}

/** Alternating long and short corner stones; only the primary wall gets them in relief. */
function quoins({ solid, wall, params }: WallSite): void {
	const amount = params.banding * params.detailLevel;
	if (amount < MIN_QUOINS) return;
	const { width, height, margin, primary } = wall;
	const count = Math.ceil(height * amount * (primary ? 2.45 : 1.55));
	const step = (height - 0.36) / count;
	for (let i = 0; i < count; i++) {
		const span = margin * (i % 2 ? 0.65 : 1);
		const [bottom, top] = [i * step, i * step + step - JOINT];
		if (primary) {
			solid.box(Role.trim, 0, span, bottom, top, 0, amount * 0.15);
			solid.box(Role.trim, width - span, width, bottom, top, 0, amount * 0.15);
		} else {
			solid.panel(Role.trim, 0, span, bottom, top, 0.018);
			solid.panel(Role.trim, width - span, width, bottom, top, 0.018);
		}
	}
}
