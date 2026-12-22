/** Recessed window and door openings: masonry cut, reveals, pane, surround and mullions. */

import { MaterialRole as Role } from '../facade/facade-types.ts';
import type { Surface } from '../facade/surface-frame.ts';
import { archHead, archHeight, archRise, type Opening } from './historic-arch.ts';
import type { HistoricParams } from './historic-params.ts';
import { portalDoor } from './historic-portal.ts';
import { dressWindow } from './historic-surround.ts';
import type { Bay, Story } from './historic-topology.ts';

/** Smallest opening half-width in meters; narrower bays stay blind. */
const MIN_RADIUS = 0.08;
/** Recess of the pane or door leaf behind the wall face in meters. */
const PANE_RECESS = 0.16;
/** Detail level from which the door gets a transom post. */
const TRANSOM_DETAIL = 0.5;
/** Detail level from which windows get a central mullion. */
const MULLION_DETAIL = 0.22;
/** Detail level from which windows get a transom bar. */
const TRANSOM_BAR_DETAIL = 0.45;
/** Detail level from which street windows get head tracery. */
const TRACERY_DETAIL = 0.7;
/** Smallest arch rise in meters that receives head tracery. */
const MIN_TRACERY_RISE = 0.22;

/**
 * Builds one real recessed opening per bay and story; LOD 1 keeps the cut and arch but omits
 * the surround, door and mullions.
 *
 * @param surface - Opaque wall surface.
 * @param glass - Glazing surface of the same wall.
 * @param bay - Bay whose cell is filled.
 * @param floor - Story whose cell is filled.
 * @param params - Validated coordinates.
 * @param orielDepth - Wall face depth of the cell in meters (oriel front or `0`).
 * @returns `1` when an opening was cut, `0` for a blind cell.
 */
export function windowCell(
	surface: Surface,
	glass: Surface,
	bay: Bay,
	floor: Story,
	params: Readonly<HistoricParams>,
	orielDepth: number
): number {
	const opening = measureOpening(bay, floor, params, orielDepth);
	if (!opening) {
		surface.panel(Role.wall, bay.left, bay.right, floor.bottom, floor.top, orielDepth);
		return 0;
	}
	reveal(surface, glass, bay, floor, opening);
	archHead(surface, glass, params.arch, opening);
	if (surface.lod === 1) return 1;
	dressWindow(surface, params, opening, floor.index);
	const { center, spring, head, pane } = opening;
	if (opening.door) {
		portalDoor(surface, opening, params.detailLevel);
		if (params.detailLevel <= TRANSOM_DETAIL) return 1;
		surface.panel(Role.timber, center - 0.03, center + 0.03, spring, head, pane + 0.04);
		return 1;
	}
	if (params.detailLevel > MULLION_DETAIL) mullions(surface, params, opening);
	return 1;
}

/** Sizes the opening from bay, story and coordinates; `null` when the bay is too narrow. */
function measureOpening(
	bay: Bay,
	floor: Story,
	params: Readonly<HistoricParams>,
	depth: number
): Opening | null {
	const { bottom, top, emphasis } = floor;
	const door = bay.portal && floor.index === 0;
	const height = top - bottom;
	const radius = bay.width * (door ? 0.325 : 0.25 + 0.04 * params.hierarchy) * bay.fit;
	if (radius < MIN_RADIUS) return null;
	const sill = bottom + height * (door ? 0 : 0.22 - 0.105 * params.balconyDepth);
	const head = top - height * (0.105 + 0.074 * params.surround);
	const rise = Math.min((head - sill) * (door ? 0.42 : 0.72), radius * archRise(params.arch));
	const trim = params.surround * params.detailLevel * bay.fit * emphasis * 0.15;
	const spring = head - rise;
	const center = bay.center;
	const pane = depth - PANE_RECESS;
	return { door, center, radius, sill, spring, head, top, rise, depth, pane, trim };
}

/** Wall around the opening, the three reveal faces and the recessed pane or door leaf. */
function reveal(surface: Surface, glass: Surface, bay: Bay, floor: Story, opening: Opening): void {
	const { center, radius, sill, spring, depth, pane } = opening;
	const { bottom, top } = floor;
	const low = center - radius;
	const high = center + radius;
	surface.panel(Role.wall, bay.left, low, bottom, top, depth);
	surface.panel(Role.wall, high, bay.right, bottom, top, depth);
	surface.panel(Role.wall, low, high, bottom, sill, depth);
	surface.quad(Role.trim, low, sill, pane, low, spring, pane, low, spring, depth, low, sill, depth);
	surface.quad(
		Role.trim,
		high,
		sill,
		depth,
		high,
		spring,
		depth,
		high,
		spring,
		pane,
		high,
		sill,
		pane
	);
	surface.quad(Role.trim, low, sill, depth, high, sill, depth, high, sill, pane, low, sill, pane);
	if (opening.door) {
		surface.panel(Role.door, low, high, sill, spring, pane);
		return;
	}
	glass.panel(Role.glass, low, high, sill, spring, pane);
	if (surface.lod) glass.mesh.cells(0, 1, 0);
}

/** Central mullion, transom bar and, on street walls, diagonal head tracery. */
function mullions(surface: Surface, params: Readonly<HistoricParams>, opening: Opening): void {
	const { center, radius, sill, spring, head, pane } = opening;
	const detail = params.detailLevel;
	const bar = 0.018 + 0.016 * detail;
	const transom = sill + (spring - sill) * 0.72;
	surface.panel(Role.timber, center - bar, center + bar, sill, head, pane + 0.055);
	if (detail < TRANSOM_BAR_DETAIL) return;
	surface.panel(
		Role.timber,
		center - radius,
		center + radius,
		transom - bar,
		transom + bar,
		pane + 0.046
	);
	const street = surface.scope.context.edgeRole === 'street';
	if (head - spring < MIN_TRACERY_RISE || detail < TRACERY_DETAIL || !street) return;
	surface.panel(
		Role.timber,
		center - radius,
		center + radius,
		spring - bar,
		spring + bar,
		pane + 0.05
	);
	const tracery = spring + (head - spring) * archHeight(0.7, params.arch);
	for (let side = -1; side <= 1; side += 2) {
		surface.beam(
			Role.timber,
			center,
			spring,
			center + radius * side * 0.7,
			tracery,
			bar,
			pane + 0.04
		);
	}
}
