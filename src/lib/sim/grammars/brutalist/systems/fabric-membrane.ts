/**
 * Closed form of a fabric mold filled with wet concrete.
 *
 * A membrane under hydrostatic pressure obeys `-T w'' = ρg (H - y)` with `w(0) = w(H) = 0`, so
 * `w = ρg / 6T · y (H - y)(2H - y)`: the belly sits at 0.423 H, below the middle. Across the bay the
 * section is multiplied by the parabola `4x (1 - x)`.
 */

/** Largest value of `t (1 - t)(2 - t)`, reached at `t = 1 - 1 / √3`. */
const PEAK = 2 / (3 * Math.sqrt(3));

/** Mean of the normalized bulge over a whole pillow. */
export const MEAN_BULGE = 1 / 4 / PEAK / 1.5;

/** Bulge at a height share `t` in [0, 1] of the pillow; 1 at the belly, 0 at both ties. */
export function hydrostaticSection(t: number): number {
	return (t * (1 - t) * (2 - t)) / PEAK;
}

/** Bulge at a width share `x` in [0, 1] of the pillow. */
export function crossSection(x: number): number {
	return 4 * x * (1 - x);
}

/** Partial derivatives of the bulge by the width share and by the height share. */
export function bulgeSlope(x: number, t: number): readonly [across: number, up: number] {
	const across = 4 * (1 - 2 * x) * hydrostaticSection(t);
	return [across, (crossSection(x) * (2 - 6 * t + 3 * t * t)) / PEAK];
}
