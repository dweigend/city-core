/** Recessed window and door openings: masonry cut, reveals, pane, mullions, door and entry stair. */

import { MaterialRole as Role } from '../facade/facade-types.ts';
import { Face } from '../facade/surface-frame.ts';
import { archHead, archHeight, archRise, type Opening } from './historic-arch.ts';
import type { HistoricParams } from './historic-params.ts';
import { dressWindow } from './historic-surround.ts';
import type { Bay, Story, WallSite } from './historic-topology.ts';

/** Smallest opening half-width in meters; narrower bays stay blind. */
const MIN_RADIUS = 0.08;
/** Recess of the pane or door leaf behind the wall face in meters. */
const PANE_RECESS = 0.16;
/** Detail levels from which windows get a mullion, a transom bar and street head tracery. */
const MULLION_DETAIL = 0.22;
const TRANSOM_BAR_DETAIL = 0.45;
const TRACERY_DETAIL = 0.7;
/** Smallest arch rise in meters that receives head tracery. */
const MIN_TRACERY_RISE = 0.22;
/** Detail levels from which the door gets panels with handles and a transom post. */
const PANEL_DETAIL = 0.15;
const TRANSOM_DETAIL = 0.5;
/** Raised panels per door leaf. */
const PANELS = 3;
/** Maximum stair riser height and tread depth in meters; the lowest step reaches furthest out. */
const RISER = 0.18;
const TREAD = 0.24;

/**
 * Builds one recessed opening per bay and story on the wall face at `depth` meters; LOD 1 keeps
 * the cut and arch but omits the surround, door and mullions. Returns the openings cut, `0` or `1`.
 */
export function windowCell(site: WallSite, bay: Bay, floor: Story, depth: number): number {
	const { solid, params } = site;
	const opening = measureOpening(bay, floor, params, depth);
	if (!opening) {
		solid.panel(Role.wall, bay.left, bay.right, floor.bottom, floor.top, depth);
		return 0;
	}
	reveal(site, bay, floor, opening);
	archHead(site, opening);
	if (solid.lod === 1) return 1;
	dressWindow(site, opening, floor.index);
	if (opening.door) portalDoor(site, opening);
	else if (params.detailLevel > MULLION_DETAIL) mullions(site, opening);
	return 1;
}

/** Sizes the opening from bay, story and coordinates; `null` when the bay is too narrow. */
function measureOpening(
	{ portal, center, width, fit }: Bay,
	{ index, bottom, top, emphasis }: Story,
	params: Readonly<HistoricParams>,
	depth: number
): Opening | null {
	const door = portal && index === 0;
	const height = top - bottom;
	const radius = width * (door ? 0.325 : 0.25 + 0.04 * params.hierarchy) * fit;
	if (radius < MIN_RADIUS) return null;
	const sill = bottom + height * (door ? 0 : 0.22 - 0.105 * params.balconyDepth);
	const head = top - height * (0.105 + 0.074 * params.surround);
	const rise = Math.min((head - sill) * (door ? 0.42 : 0.72), radius * archRise(params.arch));
	const trim = params.surround * params.detailLevel * fit * emphasis * 0.15;
	const spring = head - rise;
	const pane = depth - PANE_RECESS;
	return { door, center, radius, sill, spring, head, top, rise, depth, pane, trim };
}

/** Wall around the opening, the three reveal faces and the recessed pane or door leaf. */
function reveal({ solid, glass }: WallSite, bay: Bay, floor: Story, opening: Opening): void {
	const { center, radius, sill, spring, depth, pane, door } = opening;
	const { bottom, top } = floor;
	const left = center - radius;
	const right = center + radius;
	solid.panel(Role.wall, bay.left, left, bottom, top, depth);
	solid.panel(Role.wall, right, bay.right, bottom, top, depth);
	solid.panel(Role.wall, left, right, bottom, sill, depth);
	solid.extrude(Role.trim, left, sill, left, spring, pane, depth);
	solid.extrude(Role.trim, right, sill, right, spring, depth, pane);
	solid.extrude(Role.trim, left, sill, right, sill, depth, pane);
	const leaf = door ? solid : glass;
	leaf.panel(door ? Role.door : Role.glass, left, right, sill, spring, pane);
	if (!door && solid.lod) glass.mesh.cells(0, 1, 0);
}

/** Central mullion, transom bar and, on street walls, diagonal head tracery. */
function mullions({ solid, wall, params }: WallSite, opening: Opening): void {
	const { center, radius, sill, spring, head, pane } = opening;
	const detail = params.detailLevel;
	const bar = 0.018 + 0.016 * detail;
	const transom = sill + (spring - sill) * 0.72;
	solid.post(Role.timber, center, bar, sill, head, pane + 0.055);
	if (detail < TRANSOM_BAR_DETAIL) return;
	solid.post(Role.timber, center, radius, transom - bar, transom + bar, pane + 0.046);
	if (head - spring < MIN_TRACERY_RISE || detail < TRACERY_DETAIL || !wall.street) return;
	solid.post(Role.timber, center, radius, spring - bar, spring + bar, pane + 0.05);
	const y = spring + (head - spring) * archHeight(0.7, params.arch);
	for (let side = -1; side <= 1; side += 2) {
		const x = center + radius * side * 0.7;
		solid.beam(Role.timber, center, spring, x, y, bar, pane + 0.04);
	}
}

/** Entry stair and, with enough detail, two paneled leaves with handles and a transom post. */
function portalDoor({ solid, params }: WallSite, opening: Opening): void {
	const { center, radius, sill, spring, head, depth, pane } = opening;
	const steps = Math.max(1, Math.ceil(sill / RISER));
	const [left, right] = [center - radius - 0.22, center + radius + 0.22];
	for (let i = 0; i < steps; i++) {
		const front = depth + 0.32 + (steps - 1 - i) * TREAD;
		const [bottom, top] = [(sill * i) / steps, (sill * (i + 1)) / steps];
		solid.box(Role.trim, left, right, bottom, top, depth, front, Face.exposed ^ Face.bottom);
	}
	if (params.detailLevel < PANEL_DETAIL) return;
	for (let side = -1; side <= 1; side += 2) {
		const x = center + side * radius * 0.5;
		for (let i = 0; i < PANELS; i++) {
			const y = sill + ((spring - sill) * i) / PANELS;
			const top = y + (spring - sill) / PANELS - 0.08;
			solid.block(Role.timber, x, radius * 0.4, y + 0.08, top, depth - 0.16, depth - 0.11);
		}
		const handle = center + side * 0.09;
		solid.block(Role.trim, handle, 0.02, sill + 0.9, sill + 1.15, depth - 0.11, depth - 0.05);
	}
	if (params.detailLevel <= TRANSOM_DETAIL) return;
	solid.post(Role.timber, center, 0.03, spring, head, pane + 0.04);
}
