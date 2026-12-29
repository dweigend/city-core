/** Stage 3, people: external drums, zigzag stairs and escalators claim their strips first. */

import { type CirculationSite, floorLevels, openSites } from '../core/circulation-sites.ts';
import { loftScale } from '../core/loft-map.ts';
import type { Point, TubeTier, TubeWall } from '../core/tube-types.ts';
import { mix } from '../core/vector-math.ts';
import { ESCALATOR_LIFT } from '../kit/escalator-kit.ts';
import { rollOf } from './part-ranks.ts';
import type { SpaceReservations } from './space-reservations.ts';
import { transitBoxes } from './transit-boxes.ts';
import { transitVariants } from './transit-variants.ts';
import type { TubeAxes } from './tube-axes.ts';

/** Upright drum with a bridge at every level. */
export interface DrumTransit {
	readonly kind: 'drum';
	/** Houses service shafts behind ribbed steel instead of a glazed stair. */
	readonly isService: boolean;
	readonly x: number;
	readonly radius: number;
}

/** Zigzag stair between two landings. */
export interface StairTransit {
	readonly kind: 'stair';
	readonly x0: number;
	readonly x1: number;
}

/** Diagonal glazed tube. */
export interface EscalatorTransit {
	readonly kind: 'escalator';
	readonly path: readonly Point[];
	readonly bridges: readonly [foot: number, exit: number];
	/** Points on the axis that hang from the building between two columns. */
	readonly hangers: readonly Point[];
	readonly radius: number;
}

/** External circulation element on one wall. */
export type TransitPlan = (DrumTransit | StairTransit | EscalatorTransit) & {
	readonly key: string;
	readonly wall: TubeWall;
	/** Distance of the element from the wall in meters. */
	readonly z: number;
	readonly levels: readonly number[];
};

/** Possible position of one element. */
export interface TransitSpot {
	readonly key: string;
	readonly site: CirculationSite;
	/** Starts at the left (`0`) or right (`1`) end of the site. */
	readonly side: 0 | 1;
}

/** Transit shares at which the first and the last element appear. */
const THRESHOLDS = [0.08, 0.95] as const;
/** Sites from this length on hold two elements, in meters. */
const LONG_SITE = 13;
/** Sites on a drum. */
const DRUM_SITES = 4;

/** Adds circulation element by element while `transit` grows; blocked elements shrink or drop. */
export function planTransit(
	tier: TubeTier,
	axes: TubeAxes,
	reservations: SpaceReservations
): TransitPlan[] {
	const levels = floorLevels(tier);
	if (!tier.isGround || levels.length < 2 || axes.transit <= 0) return [];
	const spots = rankSpots(tier, axes);
	return spots.flatMap((spot, i) => {
		if (axes.transit < mix(...THRESHOLDS, i / Math.max(4, spots.length))) return [];
		const variants = transitVariants(tier, axes, spot, levels);
		const chosen = reservations.claimFirst(variants, (plan) => ({
			group: plan.key,
			boxes: transitBoxes(plan, tier).map((box) => ({ wall: plan.wall, box }))
		}));
		return chosen ? [narrowed(chosen)] : [];
	});
}

/** Shrinks round shafts to the narrowest place that they pass on a lofted wall. */
function narrowed(plan: TransitPlan): TransitPlan {
	const { wall, z, levels } = plan;
	if (!wall.loft || plan.kind === 'stair') return plan;
	const x = wall.width / 2;
	const girth = Math.min(...levels.map((y) => loftScale(wall, [x, y, z])));
	const radius = plan.radius * girth;
	if (plan.kind === 'drum') return { ...plan, radius };
	// The narrower tube keeps its floor on the levels.
	const drop = (plan.radius - radius) * ESCALATOR_LIFT;
	const lower = ([px, y, depth]: Point): Point => [px, y - drop, depth];
	return { ...plan, radius, path: plan.path.map(lower), hangers: plan.hangers.map(lower) };
}

/** Sites in the order in which they fill up: streets and long walls first, with a seeded choice. */
function rankSpots(tier: TubeTier, { order }: TubeAxes): TransitSpot[] {
	const sites = sitesOf(tier);
	const longest = Math.max(1, ...sites.map(({ wall }) => wall.width));
	const weight = ({ wall }: CirculationSite) => {
		const isStreet = Number(wall.scope.context.edgeRole === 'street');
		const chance = rollOf(tier, 'transit-wall', wall.edgeIndex);
		return isStreet * 2 + (wall.width / longest) * 1.5 + chance * mix(1, 0.4, order);
	};
	const ranked = sites.toSorted((a, b) => weight(b) - weight(a));
	const isLeft = ({ wall }: CirculationSite) => rollOf(tier, 'transit-side', wall.edgeIndex) < 0.5;
	const first = ranked.map((site): TransitSpot => {
		return { key: `${site.wall.edgeIndex}/a`, site, side: isLeft(site) ? 0 : 1 };
	});
	const second = ranked
		.filter(({ x0, x1 }) => x1 - x0 > LONG_SITE)
		.map((site): TransitSpot => {
			return { key: `${site.wall.edgeIndex}/b`, site, side: isLeft(site) ? 1 : 0 };
		});
	return [...first.slice(0, 1), ...second.slice(0, 1), ...first.slice(1), ...second.slice(1)];
}

/** Open straight walls, or evenly spread facets of a drum with a seeded phase. */
function sitesOf(tier: TubeTier): CirculationSite[] {
	const drum = tier.dressed.filter(({ facets }) => facets > 1);
	if (drum.length === 0) return openSites(tier);
	const phase = rollOf(tier, 'transit-phase', 0);
	return Array.from({ length: Math.min(DRUM_SITES, drum.length) }, (_, i) => {
		const wall = drum[Math.floor(((i + phase) / DRUM_SITES) * drum.length) % drum.length];
		return { wall, x0: 0, x1: wall.width };
	});
}
