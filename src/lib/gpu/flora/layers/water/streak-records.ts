/** Falling water below drip lines and window sills. Dry sources produce none (A5, A6). */

import { sampleField } from '../../../../sim/flora/contracts/surface-field.ts';
import {
	type DripLine,
	masonryToWorld,
	type WallSurface
} from '../../../../sim/flora/contracts/surfaces.ts';
import type { FloraPlan } from '../../../../sim/flora/flora-plan.ts';
import { nominalLiters } from '../../../../sim/flora/hydrology/cistern-balance.ts';
import { hashSeed, rng } from '../../../../sim/seeded-random.ts';

/** Floats per streak, two `vec4` rows. */
export const STREAK_STRIDE = 8;
/** Distance of the ribbons from the masonry in meters. */
const LIFT = 0.045;
const STREAKS_PER_LINE = 24;
/** Flow below this share of the normal flow counts as dry. */
const DRY = 0.02;
/** Runoff at a sill corner that gives a full-strength streak. */
const FULL_SILL_RUNOFF = 0.35;

/** One ribbon that falls again and again. */
interface Streak {
	readonly wall: WallSurface;
	/** Start in wall meters and fall height in meters. */
	readonly u: number;
	readonly v: number;
	readonly drop: number;
	readonly phase: number;
	readonly speed: number;
	/** Flow in [0, 1]. */
	readonly strength: number;
}

/** Rows per streak: start and fall height, then heading in radians, strength, phase and speed. */
export function waterStreaks(plan: FloraPlan, budget: number): Float32Array {
	const walls = new Map(plan.surfaces.walls.map((wall) => [wall.key, wall]));
	const supply = supplyByBuilding(plan);
	const dripping = plan.hardware.dripLines.flatMap((line) => {
		const wall = walls.get(line.wallKey);
		return wall ? lineStreaks(wall, line, supply.get(line.building) ?? 0) : [];
	});
	const streaks = [...dripping, ...plan.surfaces.walls.flatMap((wall) => sillStreaks(wall, plan))];
	const flowing = streaks.filter(({ strength, drop }) => strength > DRY && drop > 0.05);
	return new Float32Array(flowing.slice(0, budget).flatMap(streakRow));
}

/** Delivered share of the nominal drip rate: from the cistern, or from the mains without one. */
function supplyByBuilding({ surfaces, hydrology }: FloraPlan): ReadonlyMap<string, number> {
	const nominal = new Map<string, number>();
	for (const line of surfaces.dripLines) {
		nominal.set(line.building, (nominal.get(line.building) ?? 0) + nominalLiters(line));
	}
	const drawn = new Map(
		hydrology.cisterns.map(({ building, drawnLiters }) => [building, drawnLiters])
	);
	const onMains = [...nominal].filter(([building]) => !drawn.has(building));
	const mainsNominal = onMains.reduce((sum, [, liters]) => sum + liters, 0);
	const mainsShare = hydrology.massBalance.mainsLiters / Math.max(mainsNominal, 1e-6);
	return new Map(
		[...nominal].map(([building, liters]) => {
			const stored = drawn.get(building);
			return [building, stored === undefined ? mainsShare : stored / liters];
		})
	);
}

function lineStreaks(wall: WallSurface, { u0, u1, v }: DripLine, supply: number): Streak[] {
	const random = rng(hashSeed(0, 'drip-streaks', wall.key));
	return Array.from({ length: STREAKS_PER_LINE }, (_, i) => ({
		...{ wall, u: u0 + ((u1 - u0) * (i + 0.5)) / STREAKS_PER_LINE, v },
		...{ drop: Math.min(v - 0.15, 1.8 + random() * 3.8), strength: Math.min(1, supply) },
		...{ phase: random(), speed: 0.75 + random() * 0.6 }
	}));
}

/** One streak below each lower window corner, as strong as the runoff that the sill diverts. */
function sillStreaks(wall: WallSurface, { hydrology }: FloraPlan): Streak[] {
	const runoff = hydrology.surfaces.get(wall.key)?.runoff;
	if (!runoff) return [];
	const random = rng(hashSeed(0, 'sill-streaks', wall.key));
	return wall.openings.flatMap(({ u0, u1, v0 }) =>
		[u0 - 0.06, u1 + 0.06].map((u) => {
			const v = v0 - 0.04;
			const flow = sampleField(runoff, u, Math.max(0, v - 0.3));
			const drop = Math.min(v - 0.05, 1.4 + random() * 1.1);
			const strength = Math.min(1, flow / FULL_SILL_RUNOFF);
			return { wall, u, v, drop, phase: random(), speed: 1.1, strength };
		})
	);
}

function streakRow({ wall, u, v, drop, strength, phase, speed }: Streak): number[] {
	const heading = Math.atan2(wall.w[2], wall.w[0]);
	return [...masonryToWorld(wall, u, v, LIFT), drop, heading, strength, phase, speed];
}
