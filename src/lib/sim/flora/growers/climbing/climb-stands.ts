/** Chooses species and arrival of climbing stands from the succession cohorts of a wall (A6). */

import { hashSeed } from '../../../seeded-random.ts';
import type { Cohort } from '../../contracts/cohort.ts';
import { SPECIES_CATALOG } from '../../contracts/species-catalog.ts';
import type { SpeciesId } from '../../contracts/species-types.ts';
import type { WallSurface } from '../../contracts/surfaces.ts';
import { CLIMBER_ARRIVAL, climberClock } from '../../ecology/timeline.ts';

/** Single-species group of vines. */
export interface ClimbStand {
	/** `SpeciesTraits.index` of the stand. */
	readonly species: number;
	/** Growth clock in [0, 1] at which the stand arrives. */
	readonly arrival: number;
}

/** Width of one stand in meters. */
const STAND_WIDTH = 2.6;
/** Share of sunny stands that are planted wisteria. */
const WISTERIA_SHARE = 0.55;
/** Horizontal normal part toward +X or +Z from which a wall counts as sunny. */
const SUNNY = 0.5;
const CLIMBERS: readonly SpeciesId[] = ['efeu', 'wilder-wein', 'kletterhortensie'];

/** Returns a lookup from a root position in meters to its stand on one wall. */
export function climbStands(
	{ key, w }: WallSurface,
	cohorts: readonly Cohort[],
	seed: number
): (rootU: number) => ClimbStand {
	const settlers = cohorts.filter(({ speciesId }) => CLIMBERS.includes(speciesId));
	const stands = new Map<number, ClimbStand>();
	const isSunny = w[0] > SUNNY || w[2] > SUNNY;
	const foundStand = (index: number): ClimbStand => {
		const address = `${key}/${index}`;
		const founder = nearestSettler(settlers, (index + 0.5) * STAND_WIDTH);
		const isPlanted =
			isSunny && (hashSeed(seed, 'climber-stand', address) % 1000) / 1000 < WISTERIA_SHARE;
		const fallback = CLIMBERS[hashSeed(seed, 'climber', address) % CLIMBERS.length];
		const species = isPlanted ? 'blauregen' : (founder?.speciesId ?? fallback);
		const year = Math.min(CLIMBER_ARRIVAL.latest, founder?.birthYear ?? CLIMBER_ARRIVAL.latest);
		return { species: SPECIES_CATALOG[species].index, arrival: climberClock(year) };
	};
	return (rootU) => {
		const index = Math.floor(rootU / STAND_WIDTH);
		const stand = stands.get(index) ?? foundStand(index);
		stands.set(index, stand);
		return stand;
	};
}

/** Closest cohort along the wall; low ones count more because climbers root at the ground. */
function nearestSettler(settlers: readonly Cohort[], center: number): Cohort | undefined {
	let nearest: Cohort | undefined;
	let distance = Infinity;
	for (const settler of settlers) {
		const candidate = Math.abs(settler.u - center) + settler.v * 0.25;
		if (candidate >= distance) continue;
		distance = candidate;
		nearest = settler;
	}
	return nearest;
}
