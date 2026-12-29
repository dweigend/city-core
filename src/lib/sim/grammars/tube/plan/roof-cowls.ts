/** Banks of louvered hoods that exhaust the arriving air above the plant decks. */

import type { RoofField } from '../core/roof-field.ts';
import type { Point, TubeTier } from '../core/tube-types.ts';
import { mix } from '../core/vector-math.ts';
import { rollOf } from './part-ranks.ts';
import type { RoofRoom } from './roof-rooms.ts';
import type { Exhaust } from './service-plan.ts';
import type { SpaceProgram } from './space-program.ts';
import type { TubeAxes } from './tube-axes.ts';

/** Bank of hoods on a plant room. */
export interface CowlBank {
	readonly key: string;
	readonly room: RoofRoom;
	readonly positions: readonly Point[];
	readonly radius: number;
	readonly height: number;
	/** Bearing of the mouths; `undefined` for upright trumpets. */
	readonly yaw?: number;
}

/** Hoods that one deck may carry. */
interface CowlDemand {
	readonly radius: number;
	/** Number of cowls that the arriving air asks for. */
	readonly wanted: number;
}

/** Air flow that one cowl exhausts in equivalent square meters. */
const COWL_FLOW = 260;
/** Distance between cowls in shaft radii, and height of a shaft in meters. */
const COWL_PITCH = 4.4;
const COWL_HEIGHT = 1.7;

/** Hoods that exhaust the arriving air, at least one per duct of a full crown. */
export function planCowls(
	tier: TubeTier,
	axes: TubeAxes,
	rooms: readonly RoofRoom[],
	{ floorArea }: SpaceProgram,
	exhaust: Exhaust
): CowlBank[] {
	const decks = rooms.filter(({ isBox }) => !isBox);
	// Compact crowns carry slim upright hoods that stay above their room.
	const slim = Math.min(...decks.map(({ x0, x1, z0, z1 }) => Math.min(x1 - x0, z1 - z0) / 7));
	const radius = Math.min(0.48 * axes.tubeScale, tier.isApex ? slim : Infinity);
	const flow = exhaust.flow + floorArea * 0.12;
	const wanted = (axes.crown * Math.max(1 + flow / COWL_FLOW, exhaust.tubes)) / decks.length;
	return decks.flatMap((room) => cowlBanks(tier, axes, room, { radius, wanted }));
}

/** One row on a deck, or two rows that look away from each other. */
function cowlBanks(
	tier: TubeTier,
	{ fold, order }: TubeAxes,
	room: RoofRoom,
	{ radius, wanted }: CowlDemand
): CowlBank[] {
	const pitch = radius * COWL_PITCH;
	const isPitched = room.ridge > room.y1;
	// Rows on a slope follow the ridge, others run either way.
	const isAlongX = isPitched || rollOf(tier, 'cowl-axis', room.key) < 0.5;
	const [from, to] = spanOf(room, isAlongX);
	const [back, front] = spanOf(room, !isAlongX);
	const fit = Math.floor((to - from - 0.6) / pitch);
	const isDouble = front - back > radius * 9 && wanted > (isPitched ? 2 : fit);
	const count = Math.min(fit, Math.round(isDouble ? wanted / 2 : wanted));
	if (count < 1) return [];
	const single = rollOf(tier, 'cowl-side', room.key) < 0.5 ? 1 : -1;
	const slack = (fit - count) * pitch * (1 - order * 0.6);
	const shift = (rollOf(tier, 'cowl-shift', room.key) - 0.5) * slack;
	const isTrumpet = !isPitched && rollOf(tier, 'cowl', room.key) < fold;
	const y = isPitched ? mix(room.ridge, room.y1, 0.56) - 0.2 : room.y1;
	return (isDouble ? [1, -1] : [single]).map((side) => ({
		key: `cowls/${room.key}/${side}`,
		room,
		positions: Array.from({ length: count }, (_, k): Point => {
			const along = (from + to) / 2 + shift + (k - (count - 1) / 2) * pitch;
			const across = (back + front) / 2 + side * (front - back) * 0.28;
			return isAlongX ? [along, y, across] : [across, y, along];
		}),
		radius,
		height: COWL_HEIGHT,
		yaw: tier.isApex || isTrumpet ? undefined : facing(side, isAlongX)
	}));
}

function spanOf({ x0, x1, z0, z1 }: RoofField, isAlongX: boolean): readonly [number, number] {
	return isAlongX ? [x0, x1] : [z0, z1];
}

/** Bearing of mouths that look away from the middle of their room. */
function facing(side: number, isAlongX: boolean): number {
	if (!isAlongX) return (side * Math.PI) / 2;
	return side > 0 ? 0 : Math.PI;
}
