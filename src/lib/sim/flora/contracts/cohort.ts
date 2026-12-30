/** Climate input and plant cohort records of the succession model (A3, A6). */

import type { SpeciesId } from './species-types.ts';

/** Regional climate that drives sun exposure and hydrology. */
export interface SiteClimate {
	/** Annual precipitation in millimeters. */
	readonly annualRainMm: number;
	/** Direction the rain comes from, in degrees from +X toward +Z. */
	readonly rainFromDeg: number;
	/** Mean wind speed in m/s. */
	readonly windSpeedMs: number;
	/** Latitude in degrees for the annual sun path. */
	readonly latitudeDeg: number;
	/** Evaporation demand in [0.2, 1.5]; 0.6 is temperate. */
	readonly evapRate: number;
}

/** One group of plants of a species with its life interval over the succession years. */
export interface Cohort {
	/** Stable key `${surfaceKey}/${col}:${row}/${speciesId}` (A6). */
	readonly key: string;
	readonly speciesId: SpeciesId;
	readonly surfaceKey: string;
	readonly u: number;
	readonly v: number;
	/** Year in which the cohort crosses the establishment threshold. */
	readonly birthYear: number;
	readonly matureYear: number;
	/** Start of the decline; beyond the horizon when the cohort persists. */
	readonly declineYear: number;
	readonly deathYear: number;
	/** Habitat suitability in (0, 1]. */
	readonly vigor: number;
	/** Sun exposure in [0, 1]. */
	readonly sunlight: number;
	/** Moisture score in [0, 1]. */
	readonly moisture: number;
}
