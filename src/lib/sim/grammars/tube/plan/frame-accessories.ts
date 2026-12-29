/** Secondary steel and air at the edges: maintenance decks, crown stays and street intakes. */

import { divideBays } from '../../facade/storey-bays.ts';
import { exoSpan } from '../core/exo-spans.ts';
import { widestWall } from '../core/roof-field.ts';
import type { Point, TubeTier, TubeWall } from '../core/tube-types.ts';
import { toTier } from '../core/wall-frame.ts';
import { FRAME_GROUP } from './frame-plan.ts';
import type { LoadedPost } from './frame-posts.ts';
import { ramp, rankOf } from './part-ranks.ts';
import type { SpaceReservations } from './space-reservations.ts';
import { TRANSIT_GAP } from './transit-variants.ts';
import type { TubeAxes } from './tube-axes.ts';

/** Grate deck over one or more bays. */
export interface DeckPlan {
	readonly key: string;
	readonly wall: TubeWall;
	readonly x0: number;
	readonly x1: number;
	readonly y: number;
	/** Outer edge in front of the wall in meters. */
	readonly z1: number;
}

/** Raking stay from the head of a crown post to the roof. */
export interface StayPlan {
	readonly key: string;
	readonly wall: TubeWall;
	readonly from: Point;
	readonly to: Point;
	readonly radius: number;
}

/** Air intake that stands on the ground. */
export interface IntakePlan {
	readonly key: string;
	readonly wall: TubeWall;
	readonly base: Point;
	readonly height: number;
	readonly radius: number;
}

/** Free height that a deck needs in meters. */
const HEADROOM = 1.15;
/** Lowest crown with stays, their distance from wall ends and that of their feet, in meters. */
const STAY = { minRise: 2, edge: 3, depth: 1.8 } as const;
/** Lowest building with intakes in meters. */
const INTAKE_HEIGHT = 7;
const MAX_INTAKES = 3;

/** Maintenance decks on whole floor lines, interrupted by rooms, ducts and bridges. */
export function planDecks(
	tier: TubeTier,
	{ frame, braceReach, bay, order }: TubeAxes,
	columnRadius: number,
	reservations: SpaceReservations
): DeckPlan[] {
	const share = ramp(frame, 0.3, 0.75) * (1 - ramp(braceReach, 0.2, 0.75));
	const z1 = tier.exo - columnRadius - 0.02;
	if (share === 0 || columnRadius === 0 || z1 < 0.3) return [];
	return tier.dressed.flatMap((wall) =>
		tier.facadeStoreys.slice(1).flatMap(({ y0: y, index }) => {
			const key = `${wall.edgeIndex}/${index}`;
			const series = { kind: 'deck', key, index: index + wall.edgeIndex };
			if (rankOf(tier, series, order) >= share) return [];
			const bays = divideBays(wall, bay).map((span): DeckPlan => {
				const [x0, x1] = [Math.max(0, span.x0), Math.min(wall.width, span.x1)];
				return { key: `deck/${key}/${span.key}`, wall, x0, x1, y, z1 };
			});
			return joinDecks(bays.filter((deck) => claimDeck(deck, reservations)));
		})
	);
}

/** Stays behind crown posts that no duct blocks. */
export function planStays(
	{ exo, height, loft }: TubeTier,
	posts: readonly LoadedPost[],
	rise: number,
	reservations: SpaceReservations
): StayPlan[] {
	// Narrow tops of lofted tiers leave no roof between crown and plant.
	if (rise < STAY.minRise || loft) return [];
	return posts
		.filter(({ x, wall }) => x >= STAY.edge && x <= wall.width - STAY.edge)
		.map(({ key, wall, x, radii }): StayPlan => {
			const radius = radii[radii.length - 1] * 0.4;
			const from: Point = [x, height + rise, exo];
			return { key: `stay/${key}`, wall, from, to: [x, height, -STAY.depth], radius };
		})
		.filter(({ wall, from, to, radius }) => {
			const capsules = [{ from: toTier(wall, from), to: toTier(wall, to), radius }];
			return reservations.claim({ group: FRAME_GROUP, capsules });
		});
}

/** Intake cowls on the street beside the circulation. */
export function planIntakes(
	tier: TubeTier,
	{ crown, expose, bay, tubeScale }: TubeAxes,
	reservations: SpaceReservations
): IntakePlan[] {
	const wall = widestWall(tier);
	const count = Math.round(crown * expose * MAX_INTAKES);
	if (!wall || !tier.isGround || wall.facets > 1 || tier.height < INTAKE_HEIGHT) return [];
	const radius = 0.55 * tubeScale;
	const z = tier.exo + TRANSIT_GAP + radius;
	const [start, end] = exoSpan(wall, 0);
	const rank = ({ key, index }: { readonly key: string; readonly index: number }) =>
		rankOf(tier, { kind: 'intake', key, index }, 0);
	const spots = divideBays(wall, bay)
		.filter(({ x }) => x > start + 1 && x < end - 1)
		.toSorted((a, b) => rank(a) - rank(b));
	const intakes: IntakePlan[] = [];
	for (const { key, x } of spots) {
		if (intakes.length >= count) break;
		const height = 2.6 + intakes.length * 0.6;
		const intake: IntakePlan = { key: `intake/${key}`, wall, base: [x, 0, z], height, radius };
		if (claimIntake(intake, reservations)) intakes.push(intake);
	}
	return intakes;
}

function claimDeck({ wall, x0, x1, y, z1 }: DeckPlan, reservations: SpaceReservations): boolean {
	const box = { x0: x0 + 0.02, x1: x1 - 0.02, y0: y - 0.1, y1: y + HEADROOM, z0: 0, z1 };
	return reservations.claim({ group: 'deck', boxes: [{ wall, box }] });
}

function claimIntake(
	{ key, wall, base: [x, , z], height, radius }: IntakePlan,
	reservations: SpaceReservations
): boolean {
	const box = {
		x0: x - radius,
		x1: x + radius,
		y0: 0,
		y1: height + radius * 1.5,
		z0: z - radius,
		z1: z + radius * 3.2
	};
	return reservations.claim({ group: key, boxes: [{ wall, box }] });
}

function joinDecks(decks: readonly DeckPlan[]): DeckPlan[] {
	const joined: DeckPlan[] = [];
	for (const deck of decks) {
		const last = joined[joined.length - 1];
		const isNext = last && Math.abs(last.x1 - deck.x0) < 1e-6;
		if (isNext) joined[joined.length - 1] = { ...last, x1: deck.x1 };
		else joined.push(deck);
	}
	return joined;
}
