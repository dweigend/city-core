/** Packed blossom and fruit clusters by the plant layer that carries them. */

/** Floats per cluster in `BlossomLayer.clusters`, three `vec4` rows. */
export const BLOSSOM_STRIDE = 12;

/** Clusters on the plants of one layer. */
export interface BlossomLayer {
	readonly count: number;
	/**
	 * Rows: host index, curve station in [0, 1], heading in radians and reach in meters, then species
	 * index, cluster kind, length and radius, then phase, shift of the bloom in days, 0, 0. The host
	 * is a strand, a branch, or on decks a cushion for sedum and a stem for shrubs.
	 */
	readonly clusters: Float32Array;
}

/** Blossom clusters of all layers. Season and growth stay live inputs of the renderer (A8). */
export interface BlossomPlan {
	readonly total: number;
	readonly climbing: BlossomLayer;
	readonly hanging: BlossomLayer;
	readonly deck: BlossomLayer;
	readonly tree: BlossomLayer;
}

/** Name of a layer that carries blossoms. */
export type BlossomHost = 'climbing' | 'hanging' | 'deck' | 'tree';
