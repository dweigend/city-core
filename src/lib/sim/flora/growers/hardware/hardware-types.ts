/** Placed eco-hardware: soil beds, facade elements, tree furniture and the water system. */

import type { Vec3 } from '../../../ports.ts';
import type { DeckSurface, DripLine, SurfaceRect } from '../../contracts/surfaces.ts';
import type { CisternState } from '../../hydrology/hydrology-types.ts';
import type { RimSegment } from '../../surfaces/free-cells.ts';

/** Element that stands in its own local frame. */
export type HardwareKind =
	| 'algae'
	| 'trellis'
	| 'habitat'
	| 'pockets'
	| 'pergola'
	| 'tree-pit'
	| 'bench'
	| 'bowl';

/** One element. `u` runs along it, `w` points to its front and up is world Y. */
export interface HardwareItem {
	readonly kind: HardwareKind;
	/** Stable address (A6). */
	readonly key: string;
	/** Bottom center in world meters; wall elements start at the masonry plane. */
	readonly origin: Vec3;
	readonly u: Vec3;
	readonly w: Vec3;
	readonly width: number;
	readonly height: number;
	readonly depth: number;
	readonly seed: number;
}

/** Soil of one deck inside a raised rim, `SOIL_DEPTH` high. */
export interface PlantingBed {
	readonly deck: DeckSurface;
	/** Soil areas in local deck meters. */
	readonly cells: readonly SurfaceRect[];
	readonly rim: readonly RimSegment[];
}

/** Hardware of all buildings. Only `beds` remain when eco-hardware is switched off. */
export interface HardwarePlan {
	readonly beds: readonly PlantingBed[];
	readonly items: readonly HardwareItem[];
	readonly cisterns: readonly CisternState[];
	readonly dripLines: readonly DripLine[];
}
