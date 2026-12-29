/**
 * LOD-independent plan of one tube building.
 *
 * Every tier is solved once, in this order: space → load and people → flow → roof and skin. Each
 * stage claims its place in `SpaceReservations`, so later parts shift, shrink or drop. Emission only
 * reads the result; no stage knows a style name or a level of detail.
 */

import type { Envelope } from '../../../envelope/envelope.ts';
import { planTubeTiers } from '../core/tube-tiers.ts';
import type { TubeTier } from '../core/tube-types.ts';
import { mix } from '../core/vector-math.ts';
import type { TubeParams } from '../tube-params.ts';
import { capVoices } from './expression-cap.ts';
import {
	type DeckPlan,
	type IntakePlan,
	planDecks,
	planIntakes,
	planStays,
	type StayPlan
} from './frame-accessories.ts';
import { type FramePlan, planFrame } from './frame-plan.ts';
import { ramp } from './part-ranks.ts';
import {
	type CollectorFeeder,
	type CollectorRing,
	planCollector,
	planFeeders
} from './ring-collector.ts';
import { type CowlBank, planCowls } from './roof-cowls.ts';
import { planRoofRooms, type RoofRoom } from './roof-rooms.ts';
import { planTrusses, type RoofTrussPlan } from './roof-trusses.ts';
import { planServices, type ServicePlan, serviceDepth } from './service-plan.ts';
import { planSkin, type SkinRun } from './skin-plan.ts';
import { planProgram, type SpaceProgram } from './space-program.ts';
import { SpaceReservations } from './space-reservations.ts';
import { deriveAxes, type TubeAxes } from './tube-axes.ts';

/** Plant on the roof and the services that lead to it. */
interface PlantPlan {
	readonly rooms: readonly RoofRoom[];
	readonly services: ServicePlan;
	/** Ring around the crown of a lofted tier, if ducts reach it. */
	readonly collector?: CollectorRing;
	readonly feeders: readonly CollectorFeeder[];
}

/** Solved tier. */
export interface TierPlan extends FramePlan, PlantPlan {
	readonly tier: TubeTier;
	/** Derived axes after the expression cap. */
	readonly axes: TubeAxes;
	readonly program: SpaceProgram;
	readonly stays: readonly StayPlan[];
	readonly decks: readonly DeckPlan[];
	readonly intakes: readonly IntakePlan[];
	readonly cowls: readonly CowlBank[];
	readonly trusses: readonly RoofTrussPlan[];
	readonly skin: readonly SkinRun[];
}

/** Solved building. */
export interface TubePlan {
	/** Derived axes after the expression cap. */
	readonly axes: TubeAxes;
	readonly tiers: readonly TierPlan[];
}

/** Claims of the facade and of the roof; both are the same on upright tiers. */
interface TierSpace {
	readonly facade: SpaceReservations;
	readonly roof: SpaceReservations;
}

/** Smallest exoskeleton offset without ducts, and with room for ducts behind a frame, in meters. */
const EXO_OFFSET = [0.4, 0.68] as const;

/** Solves all tiers of an Envelope. */
export function planTube(envelope: Envelope, params: TubeParams): TubePlan {
	const axes = capVoices(deriveAxes(params, envelope));
	const needed = mix(...EXO_OFFSET, ramp(Math.min(axes.frame, axes.expose), 0, 0.3));
	const tiers = planTubeTiers(envelope, Math.max(axes.exoOffset, needed));
	return { axes, tiers: tiers.map((tier) => planTier(tier, axes)) };
}

/** Runs all stages; their order decides which part keeps a contested place. */
function planTier(tier: TubeTier, axes: TubeAxes): TierPlan {
	const facade = new SpaceReservations();
	// The narrow top of a lofted tier is planned in its own rigid space.
	const space = { facade, roof: tier.roof ? new SpaceReservations() : facade };
	const { roof: top = tier } = tier;
	const program = planProgram(tier, axes);
	const frame = planFrame(tier, axes, program, facade);
	const plant = planPlant(tier, axes, program, frame, space);
	const { rooms, services } = plant;
	return {
		tier,
		axes,
		program,
		...frame,
		...plant,
		stays: planStays(tier, frame.posts, frame.crownRise, facade),
		decks: planDecks(tier, axes, frame.columnRadius, facade),
		intakes: planIntakes(tier, axes, facade),
		cowls: planCowls(top, axes, rooms, program, services.exhaust),
		trusses: planTrusses(top, axes, space.roof),
		skin: planSkin(tier, axes, program, services, frame)
	};
}

/** Places the plant rooms and routes all services toward them. */
function planPlant(
	tier: TubeTier,
	axes: TubeAxes,
	program: SpaceProgram,
	{ transit, columnRadius, accents }: FramePlan,
	space: TierSpace
): PlantPlan {
	const rooms = planRoofRooms(tier.roof ?? tier, axes, program, space.roof);
	const depth = serviceDepth(tier, columnRadius);
	const collector = axes.expose > 0 ? planCollector(tier, depth, space.facade) : undefined;
	// Drums leave the rest of their wall free.
	const climbing = transit.filter(({ kind }) => kind !== 'drum');
	const transitWalls = new Set(climbing.map(({ wall }) => wall));
	const base = { tier, axes, rooms, transitWalls, columnRadius, accents, collector };
	const services = planServices({ ...base, reservations: space.facade }, program);
	const isJoined = services.ducts.some(({ end }) => end?.kind === 'collector');
	if (!collector || !isJoined) return { rooms, services, feeders: [] };
	return { rooms, services, collector, feeders: planFeeders(tier, collector, rooms, space.roof) };
}
