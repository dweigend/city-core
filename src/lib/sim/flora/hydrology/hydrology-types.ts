/** Results of the exposure and water models on walls and decks. */

import type { SurfaceField } from '../contracts/surface-field.ts';
import type { Cistern } from '../contracts/surfaces.ts';

/** Sun and rain on one surface. */
export interface SurfaceExposure {
	/** Mean annual sunlight in [0, 1]. */
	readonly sunlight: SurfaceField;
	/** Caught share of the annual rain in [0, 1]. */
	readonly rain: SurfaceField;
}

/** Solved water state of one wall or deck. */
export interface SurfaceHydrology {
	readonly surfaceKey: string;
	/** Moisture score in [0, 1]. */
	readonly moisture: SurfaceField;
	/** Surface water film in [0, 1]. */
	readonly runoff: SurfaceField;
	/** Water that the substrate holds in [0, 1]. */
	readonly retention: SurfaceField;
	readonly sunlight: SurfaceField;
	readonly meanMoisture: number;
}

/** Cistern after one balance period, in liters. */
export interface CisternState extends Cistern {
	readonly inflowLiters: number;
	readonly drawnLiters: number;
	readonly storedLiters: number;
	/** Stored share of the capacity in [0, 1]. */
	readonly fill: number;
	readonly overflowLiters: number;
}

/** Water balance over all roofs, walls and cisterns, in liters. */
export interface MassBalance {
	/** Rain on every surface plus mains water. */
	readonly inputLiters: number;
	readonly mainsLiters: number;
	readonly absorbedLiters: number;
	readonly storedLiters: number;
	readonly dischargedLiters: number;
	/** Unaccounted share of the input. */
	readonly relativeError: number;
}

/** Water state of all surfaces next to one Flora node. */
export interface HydrologyPlan {
	readonly surfaces: ReadonlyMap<string, SurfaceHydrology>;
	readonly cisterns: readonly CisternState[];
	readonly massBalance: MassBalance;
}
