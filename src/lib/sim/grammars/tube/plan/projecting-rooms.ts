/** Rooms that project from the facade as far as the moment budget of their bay allows. */

import { FREE_END } from '../core/exo-spans.ts';
import { loftScale, loftStretch } from '../core/loft-map.ts';
import type { BoxSpec, TubeTier, TubeWall } from '../core/tube-types.ts';
import { mix } from '../core/vector-math.ts';
import { columnLimit, type HungLoad } from './frame-posts.ts';
import { composedRank } from './part-composition.ts';
import { ramp, rankOf, rollOf } from './part-ranks.ts';
import type { Cell, Cluster } from './space-program.ts';
import type { SpaceReservations } from './space-reservations.ts';
import type { TubeAxes } from './tube-axes.ts';

/** Room or shallow studio bay in front of one cell. */
export interface ProjectingRoom {
	readonly key: string;
	readonly wall: TubeWall;
	readonly cell: Cell;
	readonly box: BoxSpec;
	/** Load of the room in square meters of floor. */
	readonly area: number;
	/** `area` times the distance of its center from the wall. */
	readonly moment: number;
	/** Hangs in the exoskeleton instead of on the slab edge. */
	readonly isFramed: boolean;
	/** Stable roll that selects the look. */
	readonly roll: number;
}

/** Largest projection beyond the exoskeleton and of a studio bay without a frame, in meters. */
const CANTILEVER = 1.1;
const STUDIO_DEPTH = 0.42;
/** Largest share of cells with a room. */
const MAX_SHARE = 0.6;
/** Moment in cubic meters that a bay resists: slab edge alone, and with a full frame. */
const MOMENT_BUDGET = [14, 130] as const;
/** Free height below and above a room in meters. */
const GAP = 0.2;
/** Smallest useful room in meters. */
const MIN_SIZE = { width: 1.6, height: 1.6, depth: 0.25 } as const;
/** Horizontal meters per meter of offset beyond which a slope carries no room. */
const MAX_LEAN = 1.45;

/** Hangs rooms into cells by rank; each one shrinks to the frame or drops when blocked. */
export function planProjectingRooms(
	tier: TubeTier,
	axes: TubeAxes,
	clusters: readonly Cluster[],
	reservations: SpaceReservations
): ProjectingRoom[] {
	const framing = ramp(axes.frame, 0.15, 0.6);
	const budget = mix(...MOMENT_BUDGET, ramp(axes.frame, 0.15, 0.7));
	const spent = new Map<string, number>();
	return rankedCells(tier, axes, clusters, framing).flatMap((cell): ProjectingRoom[] => {
		const bay = `${cell.wall.edgeIndex}/${cell.column}`;
		const rest = spent.get(bay) ?? budget;
		const variants = roomVariants(tier, cell, framing).filter(({ moment }) => moment <= rest);
		const room = reservations.claimFirst(variants, ({ key, wall, box }) => ({
			group: key,
			boxes: [{ wall, box }]
		}));
		if (!room) return [];
		spent.set(bay, rest - room.moment);
		return [room];
	});
}

/** Loads of all framed rooms on their neighboring posts. */
export function hungLoads(rooms: readonly ProjectingRoom[]): HungLoad[] {
	return rooms
		.filter(({ isFramed }) => isFramed)
		.map(({ wall, cell, box, area }) => {
			return { wall, x: (box.x0 + box.x1) / 2, storey: cell.storey.index, area };
		});
}

/** Cells whose rank lies below the share of rooms, lowest rank first. */
function rankedCells(
	tier: TubeTier,
	axes: TubeAxes,
	clusters: readonly Cluster[],
	framing: number
): Cell[] {
	// Silos leave no wall for shallow studio bays.
	const share = axes.infill * MAX_SHARE * Math.max(framing, 1 - ramp(axes.relief, 0.6, 0.8));
	return (
		clusters
			.flatMap(({ cells }) => cells)
			// The louvers of the inner plant need open air.
			.filter(({ isPlant }) => !isPlant)
			.map((cell) => ({ cell, rank: roomRank(tier, axes, cell) }))
			.filter(({ rank }) => rank < share)
			.toSorted((a, b) => a.rank - b.rank)
			.map(({ cell }) => cell)
	);
}

/** Workshops project first, atria last. */
function roomRank(tier: TubeTier, { order }: TubeAxes, cell: Cell): number {
	const { key, wall, column, storey, x0, x1, use } = cell;
	const index = column * 2 + storey.index * 3;
	const single = rankOf(tier, { kind: 'pod', key, index }, order * 0.6);
	const height = (storey.y0 + storey.y1) / 2 / tier.height;
	const rank = composedRank(tier, 'pod', wall, [(x0 + x1) / 2, height], single);
	return rank * { workshop: 0.75, office: 1, mechanical: 1.4, atrium: 1.6 }[use];
}

/** Useful rooms of one cell: cantilevered or flush in a frame, or a shallow studio bay. */
function roomVariants(tier: TubeTier, cell: Cell, framing: number): ProjectingRoom[] {
	const isFramed = framing > rollOf(tier, 'pod-frame', cell.key);
	const depths = isFramed
		? [tier.exo + CANTILEVER * framing, tier.exo - columnLimit(tier) - 0.1]
		: [STUDIO_DEPTH];
	return depths
		.filter((depth) => depth > MIN_SIZE.depth)
		.map((depth) => roomOf(tier, cell, depth, isFramed))
		.filter(({ box }) => {
			return trueWidth(cell, box) > MIN_SIZE.width && box.y1 - box.y0 > MIN_SIZE.height;
		});
}

function roomOf(tier: TubeTier, cell: Cell, depth: number, isFramed: boolean): ProjectingRoom {
	const { x0, x1, storey, wall } = cell;
	const inset = isFramed ? columnLimit(tier) + 0.06 : 0.12;
	// The last post stands inside of a free wall end.
	const isFreeStart = isFramed && x0 < 1e-6 && !wall.joints.start;
	const isFreeEnd = isFramed && x1 > wall.width - 1e-6 && !wall.joints.end;
	const box = {
		x0: x0 + inset + (isFreeStart ? FREE_END : 0),
		x1: x1 - inset - (isFreeEnd ? FREE_END : 0),
		y0: storey.y0 + GAP,
		y1: storey.y1 - GAP,
		z0: 0,
		z1: depth
	};
	const area = Math.max(0, box.x1 - box.x0) * depth;
	const moment = (area * depth) / 2;
	const roll = rollOf(tier, 'pod-look', cell.key);
	return { key: `pod/${cell.key}`, wall, cell, box, area, moment, isFramed, roll };
}

/** Narrowest width of a room on the profile; `0` where the surface is too flat to carry it. */
function trueWidth({ wall }: Cell, { x0, x1, y0, y1 }: BoxSpec): number {
	if (!wall.loft) return x1 - x0;
	const isFlat = [y0, y1].some((y) => loftStretch(wall, y) > MAX_LEAN);
	const scales = [y0, y1].map((y) => loftScale(wall, [(x0 + x1) / 2, y, 0]));
	return isFlat ? 0 : (x1 - x0) * Math.min(...scales);
}
