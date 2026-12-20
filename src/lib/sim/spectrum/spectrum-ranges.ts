/** Shared coordinate bounds for Spectrum leaves and preset validation. */

/** Inclusive limits in meters for cellScale and unitless ratios otherwise. */
export const SPECTRUM_RANGES = Object.freeze({
	cellScale: Object.freeze([1.2, 4.5] as const),
	stagger: Object.freeze([0, 1] as const),
	relief: Object.freeze([-1, 1] as const),
	taper: Object.freeze([0, 1] as const),
	hollow: Object.freeze([0, 1] as const),
	round: Object.freeze([0, 1] as const),
	turn: Object.freeze([0, 1] as const),
	bend: Object.freeze([-1, 1] as const),
	gap: Object.freeze([0, 0.35] as const),
	variation: Object.freeze([0, 1] as const),
	chroma: Object.freeze([0, 1] as const)
});

const KEYS = Object.keys(SPECTRUM_RANGES) as (keyof typeof SPECTRUM_RANGES)[];

/** Checks only present Spectrum coordinates, allowing unrelated grammar parameters. */
export function validateSpectrumCoords(attrs: Readonly<Record<string, unknown>>): void {
	for (const key of KEYS) {
		if (!Object.hasOwn(attrs, key)) continue;
		const value = attrs[key];
		const [min, max] = SPECTRUM_RANGES[key];
		if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max)
			throw new RangeError(`Spectrum ${key} must be a finite number in [${min}, ${max}]`);
	}
}
