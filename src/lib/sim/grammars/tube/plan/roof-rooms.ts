/** Plant rooms sized by demand: one or two decks, or boxes at the corners of the roof. */

import { clamp } from '../../facade/storey-bays.ts';
import { type RoofField, roofField } from '../core/roof-field.ts';
import type { TubeTier } from '../core/tube-types.ts';
import { mix } from '../core/vector-math.ts';
import { deckFootprints } from './deck-footprints.ts';
import { ramp, rollOf } from './part-ranks.ts';
import { hasInnerPlant, type SpaceProgram } from './space-program.ts';
import type { SpaceReservations } from './space-reservations.ts';
import type { TubeAxes } from './tube-axes.ts';

/** Plant room on the roof in the frame of its host wall. */
export interface RoofRoom extends RoofField {
	readonly key: string;
	readonly y0: number;
	/** Height of the eave. */
	readonly y1: number;
	/** Height of the ridge; equal to `y1` on flat rooms. */
	readonly ridge: number;
	/** Closed metal box at a roof corner instead of the main deck. */
	readonly isBox: boolean;
	/** Heavy plant on a tall roof needs a maintenance crane. */
	readonly hasCrane: boolean;
}

/** Free roof strip around all decks without and with exposed services, in meters. */
const DECK_MARGIN = [2.2, 3] as const;
/** Narrowest strip around any plant in meters. */
const EDGE_MARGIN = 0.9;
/** Smallest and largest share of the free roof that decks cover. */
const DECK_SHARE = [0.3, 0.72] as const;
/** Side of a free apex below which one compact deck fills it, in meters. */
const NARROW = 6;
/** Plant area per square meter of served floor. */
const PLANT_SHARE = 0.055;
/** Largest edge of a corner box in meters. */
const BOX_EDGE = 4.6;
/** Tier height from which heavy plant gets a crane, in meters. */
const CRANE_HEIGHT = 20;

/** Reserves the plant rooms: decks, or boxes on the corners of slim service towers. */
export function planRoofRooms(
	tier: TubeTier,
	axes: TubeAxes,
	program: SpaceProgram,
	reservations: SpaceReservations
): RoofRoom[] {
	if (tier.isCovered || hasInnerPlant(axes)) return [];
	const { expose, crown, gather, frame } = axes;
	// Separate systems without a frame spread their plant over the roof.
	const spread = (1 - gather) * (1 - frame) * ramp(expose, 0.3, 0.8);
	const presence = 1 - ramp(spread, 0.3, 0.5);
	const decks = expose + crown > 0.2 ? decksOf(tier, axes, program, presence) : [];
	const boxes = ramp(spread, 0.4, 0.68) * 4;
	const corners = cornerBoxes(tier, axes).filter((_, i) => i + 0.5 < boxes);
	return [...decks, ...corners].filter((room) => {
		const box = { ...room, y1: room.ridge };
		return reservations.claim({ group: room.key, boxes: [{ wall: room.wall, box }] });
	});
}

/** Decks whose area follows the demand; the seed centers, moves or splits them. */
function decksOf(
	tier: TubeTier,
	axes: TubeAxes,
	{ floorArea, slenderness }: SpaceProgram,
	presence: number
): RoofRoom[] {
	const { expose, crown, relief, fold, frame, order } = axes;
	const { field, isTight } = deckField(tier, expose);
	if (!field || presence <= 0) return [];
	const area = (field.x1 - field.x0) * (field.z1 - field.z0);
	const wanted = floorArea * PLANT_SHARE * mix(0.4, 1, expose);
	const share = clamp(wanted / area, ...DECK_SHARE) * presence;
	const rise = mix(2, 3.8, crown) + ramp(slenderness, 1.5, 3) * 0.8;
	const pitch = ramp(relief * (1 - fold) * (1 - frame), 0.12, 0.4);
	const footprints = isTight ? [field] : deckFootprints(tier, field, share, order);
	return footprints.map((footprint, i): RoofRoom => {
		const isMain = i === 0;
		// The second housing of a pair stays lower.
		const y1 = tier.height + rise * (isMain ? mix(0.9, 1.15, rollOf(tier, 'deck-rise', 0)) : 0.72);
		const [length, depth] = [footprint.x1 - footprint.x0, footprint.z1 - footprint.z0];
		const isHeavy = isMain && tier.height > CRANE_HEIGHT && crown > 0.85 && length > 5;
		return {
			...footprint,
			key: isMain ? 'plant/deck' : `plant/deck-${i}`,
			y0: tier.height,
			y1,
			ridge: y1 + pitch * clamp(depth * 0.16, 0.6, 2.6),
			isBox: false,
			hasCrane: isHeavy && !tier.isApex
		};
	});
}

/** Free field for decks; a narrow apex has no strip to spare and is filled completely. */
function deckField(tier: TubeTier, expose: number) {
	const margin = mix(...DECK_MARGIN, expose);
	const edge = roofField(tier, EDGE_MARGIN);
	const side = edge ? Math.min(edge.x1 - edge.x0, edge.z1 - edge.z0) : Infinity;
	if (tier.isApex && side < NARROW) return { field: edge, isTight: true };
	const field = roofField(tier, margin) ?? roofField(tier, margin * 0.55) ?? edge;
	return { field, isTight: false };
}

/** Boxes at the roof corners in a seeded order, each with its own height. */
function cornerBoxes(tier: TubeTier, { crown }: TubeAxes): RoofRoom[] {
	const field = roofField(tier, EDGE_MARGIN);
	if (!field) return [];
	const { wall, x0, x1, z0, z1 } = field;
	const width = Math.min(BOX_EDGE, (x1 - x0) * 0.4);
	const depth = Math.min(BOX_EDGE, (z1 - z0) * 0.4);
	const corners = [
		[x0, z1 - depth],
		[x1 - width, z0],
		[x1 - width, z1 - depth],
		[x0, z0]
	].map(([x, z], i) => {
		const isRight = i === 1 || i === 2;
		const isFront = i === 0 || i === 2;
		const footprint = {
			wall,
			x0: x,
			x1: isRight ? x1 : x0 + width,
			z0: z,
			z1: isFront ? z1 : z0 + depth
		};
		return { key: `plant/${i}`, footprint, roll: rollOf(tier, 'box', i) };
	});
	const ranked = corners.toSorted((a, b) => a.roll - b.roll);
	return ranked.map(({ key, footprint, roll }, i) => {
		// One box dominates the skyline.
		const y1 = tier.height + mix(2.4, 4.6, crown) + (i === 0 ? 2 : roll);
		const hasCrane = !tier.isApex && tier.height > CRANE_HEIGHT && crown > 0.3 + i * 0.15;
		return { ...footprint, key, y0: tier.height, y1, ridge: y1, isBox: true, hasCrane };
	});
}
