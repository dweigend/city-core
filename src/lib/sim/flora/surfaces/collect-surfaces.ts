/** Collects the complete surface inventory of all Envelopes next to a Flora node (A1, A3). */

import type { Envelope } from '../../envelope/envelope.ts';
import type {
	Cistern,
	DripLine,
	FloraSurfaces,
	Occluder,
	SlotAllocation,
	WallSurface
} from '../contracts/surfaces.ts';
import { buildingSurfaces } from './building-surfaces.ts';
import { allocateSlots, slotPoint } from './facade-slots.ts';
import { roofLinks } from './roof-links.ts';
import { treeSlots } from './tree-slots.ts';

const CISTERN = { radius: 0.46, height: 1.9, capacityLiters: 260 } as const;
/** Gap in meters between a cistern and the wall behind it. */
const CISTERN_GAP = 0.22;
const DRIP = { end: 0.4, belowEaves: 0.25, litersPerHourPerMeter: 1.9 } as const;

/** Derives walls, ledges, decks, trees, water links, irrigation and hardware strips. */
export function collectSurfaces(envelopes: readonly Envelope[], seed: number): FloraSurfaces {
	const names = envelopes.map(({ name }, i) => name || `env-${i}`);
	const occluders = envelopes.flatMap(({ volume }, i) =>
		volume.tiers.map(
			({ ring, bottomY, topY }): Occluder => ({ building: names[i], ring, bottomY, topY })
		)
	);
	const buildings = envelopes.map((envelope, i) => buildingSurfaces(envelope, names[i], occluders));
	const slots = buildings
		.filter(({ walls }) => walls.length > 0)
		.map(({ building, walls }) => allocateSlots(building, walls, occluders));
	const walls = buildings.flatMap((surfaces) => surfaces.walls);
	const decks = buildings.flatMap((surfaces) => surfaces.decks);
	return Object.freeze({
		walls: withGuides(walls, slots),
		ledges: buildings.flatMap(({ ledges }) => ledges),
		decks,
		treeSlots: treeSlots(walls, occluders, seed),
		links: roofLinks(decks, walls),
		occluders,
		dripLines: slots.flatMap(dripLinesOf),
		cisterns: slots.flatMap(cisternOf),
		slots,
		skippedPartyWalls: buildings.reduce((sum, { skippedPartyWalls }) => sum + skippedPartyWalls, 0)
	});
}

/** Climbers root at the trellises of their wall. */
function withGuides(
	walls: readonly WallSurface[],
	slots: readonly SlotAllocation[]
): WallSurface[] {
	const trellises = slots.flatMap((allocation) => allocation.trellises);
	return walls.map((wall) => ({
		...wall,
		guides: trellises.filter((slot) => slot.wall === wall).map(({ u }) => u)
	}));
}

/** One drip line below the eaves of every trellis wall. */
function dripLinesOf({ building, trellises }: SlotAllocation): DripLine[] {
	const { end, belowEaves, litersPerHourPerMeter } = DRIP;
	return [...new Set(trellises.map(({ wall }) => wall))].map(({ key, width, height }) => ({
		building,
		wallKey: key,
		u0: Math.min(end, width / 4),
		u1: width - Math.min(end, width / 4),
		v: height - belowEaves,
		litersPerHourPerMeter
	}));
}

function cisternOf({ building, cistern }: SlotAllocation): Cistern[] {
	if (!cistern) return [];
	const position = slotPoint(cistern, 0, cistern.wall.footing + CISTERN.radius + CISTERN_GAP);
	return [{ building, position, ...CISTERN }];
}
