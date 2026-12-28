/**
 * Bamboo tubes (G17): storey-high woven capsules. Every storey is a tube along the wall, and barrels
 * with round loggias break forward through it.
 */

import { MaterialRole } from '../../facade/facade-types.ts';
import {
	buildBackdrop,
	type FrameWall,
	frameWalls,
	gradedAt,
	recessOf,
	triangleShare
} from '../core/eco-frame.ts';
import { clamp, type EcoContext, type EcoTier, rollOf } from '../core/eco-layout.ts';
import { buildDeck } from '../core/eco-member.ts';
import { resolveTopology } from '../eco-params.ts';
import { WEAVE } from './bamboo-tubes-barrel.ts';
import { buildDistantTubes } from './bamboo-tubes-distant.ts';
import { planTubes, type TubeLot, type TubeStorey } from './bamboo-tubes-layout.ts';
import { buildLog, buildSlot, type LogEnd } from './bamboo-tubes-log.ts';
import { buildMouth } from './bamboo-tubes-mouth.ts';

/** Measures shared by all tubes of one wall, in meters. */
interface TubeFrame extends FrameWall {
	readonly radius: number;
	/** Radius of the round loggias. */
	readonly bore: number;
	readonly inset: number;
	/** Depth of the axis of the spanning tubes, and their foremost line. */
	readonly axis: number;
	readonly face: number;
	/** Corners of the forward barrels. */
	readonly sides: number;
}

/** Radius over the storey height, and its largest share of a lot. */
const RADIUS = 0.44;
const LOT_SHARE = 0.46;
/** Triangles of a barrel beyond those per corner, of the tube in a lot, and of one slot window. */
const BARREL_TRIANGLES = [40, 0, 0] as const;
const LOG_TRIANGLES = [28, 11, 0] as const;
const SLOT_TRIANGLES = [38, 2, 0] as const;
/** Triangles per barrel corner at LOD 0 and 1. */
const CORNER_TRIANGLES = [9, 5, 1] as const;
const MIN_SIDES = [8, 6, 3] as const;
const MAX_SIDES = [16, 10, 3] as const;
/** Shares of a wall ignore the ground floor, whose triangles the tubes may use as well. */
const GROUND_BONUS = [1.22, 1, 1] as const;
const LOG_SEGMENTS = [7, 3, 1] as const;

/** Builds spanning tubes, forward barrels and slot windows on every dressed wall. */
export function buildBambooTubes(context: EcoContext, tier: EcoTier): void {
	const topology = resolveTopology(context.params);
	for (const wall of frameWalls(context, tier)) {
		const storeys = planTubes(wall, topology);
		const frame = measureTubes(wall, storeys);
		if (context.lod === 2) {
			buildDistantTubes(frame, storeys, 0.35 + 0.35 * context.params.depth);
			continue;
		}
		buildBackdrop(frame, frame.inset, { storeys: [] });
		for (const row of storeys) buildStorey(frame, row);
	}
}

function measureTubes(wall: FrameWall, storeys: readonly TubeStorey[]): TubeFrame {
	const { context, tier } = wall;
	const { depth, solid } = context.params;
	const [{ storey, lots }] = storeys;
	const radius = Math.min(RADIUS * storey.height, LOT_SHARE * lots[0].width);
	const inset = recessOf(wall, 0.6 + 0.25 * depth);
	const axis = -0.55 * inset;
	const all = storeys.flatMap((row) => row.lots);
	const share = Math.max(0.3, all.filter(({ isForward }) => isForward).length / all.length);
	const sides = affordableSides(wall, share, { width: lots[0].width, height: storey.height });
	return {
		...wall,
		radius,
		bore: radius * (0.94 - 0.16 * solid),
		inset,
		axis,
		face: Math.min(axis + radius, tier.outReach),
		sides
	};
}

/** Even number of barrel corners that the triangle budget pays for. */
function affordableSides(
	wall: FrameWall,
	share: number,
	lot: { readonly width: number; readonly height: number }
): number {
	const { lod, params } = wall.context;
	const room = triangleShare(wall, lot) * GROUND_BONUS[lod];
	const slots = slotCount(params.solid, lot.width) * SLOT_TRIANGLES[lod];
	const fixed = LOG_TRIANGLES[lod] + (1 - share) * slots + share * BARREL_TRIANGLES[lod];
	const sides = (room - fixed) / share / CORNER_TRIANGLES[lod];
	return clamp(Math.floor(sides / 2) * 2, MIN_SIDES[lod], MAX_SIDES[lod]);
}

/** One to three slot windows per lot; a high opaque share leaves only one. */
function slotCount(solid: number, width: number): number {
	return clamp(Math.round((1.1 - solid) * width * 0.85), 1, 3);
}

function buildStorey(frame: TubeFrame, row: TubeStorey): void {
	const { storey, lots } = row;
	if (!storey.isGlazed) return;
	buildLogs(frame, row);
	for (const lot of lots) {
		if (lot.isForward) buildForward(frame, row, lot);
		else buildSlots(frame, row, lot);
	}
	buildLedger(frame, row);
}

/** Timber course that closes the gap between the tubes of two storeys. */
function buildLedger(
	{ context, tier, wall, opaque, inset, radius }: TubeFrame,
	row: TubeStorey
): void {
	const [y0, y1] = [row.y + radius * 0.94, Math.min(row.storey.y1 + 0.16, tier.height)];
	const role = MaterialRole.timber;
	if (context.lod === 0) buildDeck(opaque, { y0, y1, back: -inset, front: -0.35 * inset, role });
	else opaque.panel(role, 0, wall.width, y0, y1, 0.03 - inset);
}

/** One spanning tube per gap between forward barrels; all of them meet at the wall ends. */
function buildLogs(frame: TubeFrame, { storey, y, lots }: TubeStorey): void {
	const { context, tier, wall, opaque, radius, bore, sides, axis, inset } = frame;
	const open = lots.filter(({ isForward }) => isForward);
	const cuts = open.map(({ x }): LogEnd => ({ x, isSaddle: true }));
	const ends: LogEnd[] = [{ x: 0, isSaddle: false }, ...cuts, { x: wall.width, isSaddle: false }];
	// The saddle lies between the bore and the flat sides of the barrel.
	const cut = (bore + radius * Math.cos(Math.PI / sides)) / 2;
	opaque.paint(0.25 + 0.5 * rollOf(tier, 'weave', storey.index), WEAVE, 0.88);
	for (let i = 0; i + 1 < ends.length; i++) {
		const [start, end] = [ends[i], ends[i + 1]];
		const reach = (start.isSaddle ? cut : 0) + (end.isSaddle ? cut : 0);
		if (end.x - start.x < reach + 0.05) continue;
		const measures = { y, z: axis, radius, cut, back: -inset, segments: LOG_SEGMENTS[context.lod] };
		buildLog(opaque, { start, end, ...measures });
	}
}

/** Barrel with its loggia; the field drives how far it projects. */
function buildForward(frame: TubeFrame, { storey, y }: TubeStorey, lot: TubeLot): void {
	const { context, tier, radius, bore, face, inset, sides } = frame;
	const { depth, greenery } = context.params;
	const { x, key, isOwned } = lot;
	const reach = gradedAt(frame, 0.3 + 0.5 * depth, [x, y], [0.2, 2]);
	const name = `${key}/${storey.index}`;
	const isPlanted = context.lod === 0 && rollOf(tier, 'planter', name) < greenery;
	if (isOwned) context.counters.openings++;
	buildMouth(frame, {
		x,
		y,
		radius,
		bore,
		back: -inset,
		front: Math.min(face + reach, tier.outReach),
		sides,
		growth: isPlanted ? 0.3 + 0.5 * greenery : 0,
		drift: rollOf(tier, 'window', name)
	});
}

/** Row of slot windows in the middle of a lot. */
function buildSlots(frame: TubeFrame, { storey, y }: TubeStorey, lot: TubeLot): void {
	const { context, tier, face, radius } = frame;
	const count = slotCount(context.params.solid, lot.width);
	const pitch = Math.min(1.1, (lot.width - 0.6) / count);
	for (let i = 0; i < count; i++) {
		const x = lot.x + (i - (count - 1) / 2) * pitch;
		const drift = rollOf(tier, 'window', `${lot.key}/${storey.index}/${i}`);
		buildSlot(frame, { x, y: y + 0.05, face, radius, drift });
		if (lot.isOwned) context.counters.openings++;
	}
}
