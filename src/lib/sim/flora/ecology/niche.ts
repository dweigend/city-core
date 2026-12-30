/** Niche math of the succession model: Liebig minimum, competition, canopy shade and diversity. */

import { SPECIES_CATALOG } from '../contracts/species-catalog.ts';
import type { SpeciesId, SpeciesTraits } from '../contracts/species-types.ts';

/** Pairwise relations of a species list, row-major with one row per affected species. */
export interface SpeciesRelations {
	/** Competition by niche overlap in [0, 1]; 1 on the diagonal. */
	readonly competition: Float32Array;
	/** Leaf area that taller species hold above a species. */
	readonly shade: Float64Array;
}

const NICHE_WIDTH = 0.32;
/** Overlap that remains between species of different growth forms. */
const STRATUM_OVERLAP = 0.42;
const MIN_TOLERANCE = 0.08;

/** Suitability in [0, 1]: the scarcer of moisture and light limits growth (Liebig). */
export function suitability(species: SpeciesTraits, moisture: number, light: number): number {
	const byWater = (moisture - species.moistureOpt) / Math.max(MIN_TOLERANCE, species.moistureTol);
	const byLight = (light - species.lightOpt) / Math.max(MIN_TOLERANCE, species.lightTol);
	return Math.min(Math.exp(-0.5 * byWater ** 2), Math.exp(-0.5 * byLight ** 2));
}

/** Similar species exclude each other, while different strata coexist. */
export function relateSpecies(ids: readonly SpeciesId[]): SpeciesRelations {
	const species = ids.map((id) => SPECIES_CATALOG[id]);
	return {
		competition: Float32Array.from(species.flatMap((a) => species.map((b) => overlap(a, b)))),
		shade: Float64Array.from(
			species.flatMap((a) => species.map((b) => Math.max(0, b.canopyLai - a.canopyLai)))
		)
	};
}

/** Shannon index over the species counts; 0 is a monoculture. */
export function shannonDiversity(counts: Iterable<number>): number {
	const present = [...counts].filter((count) => count > 0);
	const total = present.reduce((sum, count) => sum + count, 0);
	return present.reduce((sum, count) => sum - (count / total) * Math.log(count / total), 0);
}

function overlap(a: SpeciesTraits, b: SpeciesTraits): number {
	if (a === b) return 1;
	const moisture = a.moistureOpt - b.moistureOpt;
	const light = a.lightOpt - b.lightOpt;
	const stratum = a.archetype === b.archetype ? 1 : STRATUM_OVERLAP;
	return Math.exp(-(moisture ** 2 + light ** 2) / (4 * NICHE_WIDTH ** 2)) * stratum;
}
