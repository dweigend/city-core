/** Joins all species records into one ordered list and one lookup table. */

import { CLIMBING_SPECIES } from './species-climbing.ts';
import { PIONEER_SPECIES } from './species-pioneer.ts';
import { ROOF_TREE_SPECIES } from './species-roof-tree.ts';
import type { SpeciesId, SpeciesTraits } from './species-types.ts';

/** All species in the order of `SpeciesTraits.index`. */
export const SPECIES_LIST: readonly SpeciesTraits[] = Object.freeze([
	...PIONEER_SPECIES,
	...CLIMBING_SPECIES,
	...ROOF_TREE_SPECIES
]);

/** Species traits by identifier. */
export const SPECIES_CATALOG = Object.freeze(
	Object.fromEntries(SPECIES_LIST.map((species) => [species.id, species]))
) as Readonly<Record<SpeciesId, SpeciesTraits>>;
