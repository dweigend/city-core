/** Continuous historicist facade coordinates: types and defaults. */

/** Facade coordinates stored in `Envelope.params`; randomness derives from `Envelope.seed` (A6). */
export interface HistoricParams {
	/** Nominal bay width in meters, in [2, 4.6]. */
	bayWidth: number;
	/** Raised basement and piano nobile emphasis, in [0, 1]. */
	hierarchy: number;
	/** Window heads from flat over segmental and round to pointed, in [0, 1]. */
	arch: number;
	/** Depth of the shared upper arcade (giant order), in [0, 1]. */
	orderSpan: number;
	/** Stone surround and pediment development, in [0, 1]. */
	surround: number;
	/** Oriel and side pavilion depth, in [0, 1]. */
	projection: number;
	/** From French-window guard to continuous gallery, in [0, 1]. */
	balconyDepth: number;
	/** Course profile and eave overhang, in [0, 1]. */
	cornice: number;
	/** Parapet, mansard and gable silhouette, in [0, 1]. */
	gable: number;
	/** Railing porosity and diagonal tracery, in [0, 1]. */
	lattice: number;
	/** Exposed carpentry and half-timbering, in [0, 1]. */
	craft: number;
	/** Quoin and rustication strength, in [0, 1]. */
	banding: number;
	/** Warm tint bias of masonry and roofing, in [0, 1]; shading only. */
	warmth: number;
	/** Seeded per-bay tint drift, in [0, 1]. Unlike in `spectrum`, it never changes the shape. */
	variation: number;
	/** Ornament density from bare to fully dressed, in [0, 1]. */
	detailLevel: number;
	/** Master switch for every balcony assembly. */
	balconies: boolean;
	/** Balcony spread: accent bay, alternating bays, every bay, continuous gallery; in [0, 1]. */
	balconySpread: number;
}

/** Global ornament controls shared by every preset unless overridden. */
export const ORNAMENT_DEFAULTS = Object.freeze({
	detailLevel: 1,
	balconies: true,
	balconySpread: 0.33
});

/** Neutral mid-century tenement used when a coordinate is not authored. */
export const HISTORIC_DEFAULTS: Readonly<HistoricParams> = Object.freeze({
	bayWidth: 3.1,
	hierarchy: 0.72,
	arch: 0.34,
	orderSpan: 0.25,
	surround: 0.76,
	projection: 0.48,
	balconyDepth: 0.42,
	cornice: 0.72,
	gable: 0.45,
	lattice: 0.56,
	craft: 0.12,
	banding: 0.4,
	warmth: 0.6,
	variation: 0.25,
	...ORNAMENT_DEFAULTS
});

/** Smoothstep of `value` over `[start, end]`, clamped outside it. */
export function ramp(value: number, start = 0, end = 1): number {
	const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
	return t * t * (3 - 2 * t);
}
