/** Runs the ecological succession on all walls, decks and free ground. */

import type { Cohort } from '../contracts/cohort.ts';
import type { SpeciesId } from '../contracts/species-types.ts';
import type { FloraSurfaces } from '../contracts/surfaces.ts';
import type { HydrologyPlan } from '../hydrology/hydrology-types.ts';
import { deckHabitat, wallHabitat } from './habitat.ts';
import { shannonDiversity } from './niche.ts';
import { simulateSurface } from './surface-succession.ts';

/** Plant cohorts of all surfaces with their life intervals. */
export interface SuccessionPlan {
	readonly cohorts: readonly Cohort[];
	/** Number of cohorts by species. */
	readonly speciesCounts: ReadonlyMap<SpeciesId, number>;
	/** Shannon index over the species counts. */
	readonly shannonIndex: number;
}

/** Wisteria is missing because it never arrives on its own. */
const WALL_SPECIES: readonly SpeciesId[] = [
	'krustenflechte',
	'polstermoos',
	'fugengras',
	'efeu',
	'wilder-wein',
	'kletterhortensie'
];
const DECK_SPECIES: readonly SpeciesId[] = ['sedum', 'dachgras', 'dachstrauch'];

/** Simulates every surface that has a water state. */
export function planSuccession(
	{ walls, decks, grounds }: FloraSurfaces,
	{ surfaces }: HydrologyPlan,
	seed: number
): SuccessionPlan {
	const habitats = [
		...walls.flatMap((wall) => {
			const water = surfaces.get(wall.key);
			return water ? [wallHabitat(wall, water, WALL_SPECIES)] : [];
		}),
		...[...decks, ...grounds].flatMap((deck) => {
			const water = surfaces.get(deck.key);
			return water ? [deckHabitat(deck, water, DECK_SPECIES)] : [];
		})
	];
	const cohorts = habitats.flatMap((habitat) => simulateSurface(habitat, seed));
	const groups = Map.groupBy(cohorts, ({ speciesId }) => speciesId);
	const speciesCounts = new Map([...groups].map(([id, members]) => [id, members.length]));
	return Object.freeze({
		cohorts,
		speciesCounts,
		shannonIndex: shannonDiversity(speciesCounts.values())
	});
}
