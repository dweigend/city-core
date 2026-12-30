/** Finds upright masonry strips between the windows and shares them out to the hardware (A2). */

import type { Vec3 } from '../../ports.ts';
import { ringContains } from '../contracts/ring-geometry.ts';
import {
	type FacadeSlot,
	type Occluder,
	type SlotAllocation,
	surfaceToWorld,
	type WallSurface
} from '../contracts/surfaces.ts';
import { freeCells } from './free-cells.ts';

const MIN_WIDTH = 0.38;
/** Unusable masonry at each wall corner in meters. */
const CORNER_GAP = 0.12;
/** Long blank walls are divided into slots of about this width. */
const SLOT_WIDTH = 2.4;
/** Horizontal direction with the most sun; +Z is south. */
const SUNNY = [0.45, 0.89] as const;
const MIN_SUN = 0.3;
/** Free space in meters that hardware needs in front of a wall. */
const CLEARANCE = 0.9;
/** Free width in meters on both sides of an entrance. */
const DOOR_GAP = 0.6;
/** Windows that start lower than this in meters may be entrances. */
const DOOR_SILL = 0.35;
/** Lowest wall in meters that a water station fits. */
const STATION_HEIGHT = 3.4;
const TRELLIS_COUNT = 4;

/** Ranks the free slots of one building by sun, then hands them out in order. */
export function allocateSlots(
	building: string,
	walls: readonly WallSurface[],
	occluders: readonly Occluder[]
): SlotAllocation {
	const baseY = Math.min(...walls.map(({ origin }) => origin[1]));
	const ranked = walls
		.flatMap(slotsOf)
		.filter((slot) => isClear(slot, occluders))
		.sort((a, b) => sunShare(b) - sunShare(a) || a.u - b.u);
	const ground = ranked.filter(
		({ wall }) => wall.origin[1] - baseY < 0.5 && wall.height > STATION_HEIGHT
	);
	const [cistern, algae] = waterStation(ground.filter(isBesideDoors));
	const free = ranked.filter((slot) => slot !== cistern && slot !== algae);
	const trellises = everySecondFirst(free.filter((slot) => sunShare(slot) > MIN_SUN)).slice(
		0,
		TRELLIS_COUNT
	);
	const rest = free.filter((slot) => !trellises.includes(slot));
	const sunny = rest.filter((slot) => sunShare(slot) > MIN_SUN);
	return { building, cistern, algae, trellises, rest: sunny.length > 3 ? sunny : rest };
}

/** World position in front of a slot at height `v`, `away` meters off the wall frame. */
export function slotPoint({ wall, u }: FacadeSlot, v: number, away: number): Vec3 {
	return surfaceToWorld(wall, u, v, away);
}

/** Two neighboring slots for the barrel and the algae column, close to the middle of a wall. */
function waterStation(ground: readonly FacadeSlot[]): readonly FacadeSlot[] {
	const offCenter = ([{ wall, u }]: readonly FacadeSlot[]) => Math.abs(u - wall.width / 2);
	const pairs = ground
		.map((_, i) => ground.slice(i, i + 2))
		.filter(([slot, next]) => next?.wall === slot.wall);
	const station = pairs
		.filter(([slot]) => slot.wall === pairs[0][0].wall)
		.sort((a, b) => offCenter(a) - offCenter(b))[0];
	return station ?? ground.slice(0, 1);
}

/** Standing hardware must not block an entrance. */
function isBesideDoors({ wall, u }: FacadeSlot): boolean {
	return wall.openings
		.filter(({ kind, v0 }) => kind === 'door' || v0 < DOOR_SILL)
		.every(({ u0, u1 }) => u < u0 - DOOR_GAP || u > u1 + DOOR_GAP);
}

/** Neighbors rarely carry the same element when every second candidate comes first. */
function everySecondFirst(slots: readonly FacadeSlot[]): FacadeSlot[] {
	return [...slots.filter((_, i) => i % 2 === 0), ...slots.filter((_, i) => i % 2 === 1)];
}

function slotsOf(wall: WallSurface): FacadeSlot[] {
	const full = { v0: 0, v1: wall.height };
	const area = { u0: CORNER_GAP, u1: wall.width - CORNER_GAP, ...full };
	const holes = wall.openings.map(({ u0, u1 }) => ({ u0, u1, ...full }));
	return freeCells(area, holes).flatMap(({ u0, u1 }) => {
		if (u1 - u0 < MIN_WIDTH) return [];
		const count = Math.max(1, Math.round((u1 - u0) / SLOT_WIDTH));
		const width = (u1 - u0) / count;
		return Array.from({ length: count }, (_, i) => ({ wall, u: u0 + (i + 0.5) * width, width }));
	});
}

function sunShare({ wall }: FacadeSlot): number {
	return wall.w[0] * SUNNY[0] + wall.w[2] * SUNNY[1];
}

function isClear(slot: FacadeSlot, occluders: readonly Occluder[]): boolean {
	const [x, y, z] = slotPoint(slot, 1, slot.wall.footing + CLEARANCE);
	return !occluders.some(
		({ ring, bottomY, topY }) => y > bottomY && y < topY && ringContains(ring, x, z)
	);
}
