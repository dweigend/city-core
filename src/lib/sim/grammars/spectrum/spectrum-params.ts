/** Style coordinates of the Spectrum grammar and their defaults. */

/** Continuous coordinates for geometry and live shading. */
export interface SpectrumParams {
	/** Bay width and floor height in meters, in [1.2, 4.5]. */
	bayWidth: number;
	/** Odd-row offset as a share of half a pitch. */
	stagger: number;
	/** Signed cell relief. */
	relief: number;
	/** Lip contraction or cove curvature. */
	taper: number;
	/** Slit and aperture opening. */
	hollow: number;
	/** Contour shape from square to round. */
	round: number;
	/** Yaw as a share of 78 degrees. */
	turn: number;
	/** Pitch as a share of 38 degrees, positive down. */
	bend: number;
	/** Footprint inset as a share of the cell radius. */
	gap: number;
	/** Seeded cell-to-cell drift of pose and tone. */
	variation: number;
	/** Live saturation of the mineral and lining colors. */
	chroma: number;
}

/** Coordinates of the `monolith-pods` preset, used for every unset value. */
export const SPECTRUM_DEFAULTS: Readonly<SpectrumParams> = Object.freeze({
	bayWidth: 3.2,
	stagger: 0.82,
	relief: 0.86,
	taper: 0.48,
	hollow: 0,
	round: 0,
	turn: 0.32,
	bend: 0,
	gap: 0.035,
	variation: 0.28,
	chroma: 0.04
});
