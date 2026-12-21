/** Live renderer overrides of uniform-cadence grammar parameters (A8): validated, never structural. */

import { grammars } from '../../sim/grammars/index.ts';
import { SPECTRUM_RANGES } from '../../sim/spectrum/index.ts';

/** Per-parameter shading overrides; `null` restores each node's authored value. */
export interface EnvelopeOverrides {
	/** Historic masonry and roofing warmth in [0, 1], or `null`. */
	warmth: number | null;
	/** Spectrum saturation in [0, 1], or `null`. */
	chroma: number | null;
}

/** Inclusive bounds of every overridable uniform-cadence parameter. */
const UNIFORM_RANGES: Readonly<Record<keyof EnvelopeOverrides, readonly [number, number]>> =
	Object.freeze({
		warmth: grammars.historic.parameters.warmth.range,
		chroma: SPECTRUM_RANGES.chroma
	});

/** Grammar parameters that exist but rebuild geometry, so they cannot be overridden live. */
const STRUCTURAL_KEYS = new Set([
	...Object.keys(grammars.historic.parameters),
	...Object.entries(grammars.industrial.parameters)
		.filter(([, parameter]) => parameter.cadence !== 'uniform')
		.map(([key]) => key),
	...Object.keys(SPECTRUM_RANGES)
]);

/**
 * Creates a live override table that validates every assignment.
 *
 * @returns Sealed overrides, all `null`; assigning an invalid key or value throws `RangeError`.
 */
export function createOverrides(): EnvelopeOverrides {
	const values: EnvelopeOverrides = Object.seal({ warmth: null, chroma: null });
	return new Proxy(values, {
		set(target, key, value) {
			const name = checkedKey(key);
			target[name] = checkedValue(name, value);
			return true;
		},
		defineProperty() {
			throw new RangeError('envelopeStyle.overrides accepts plain assignments only');
		}
	});
}

/**
 * Replaces every override from an untrusted patch; omitted keys return to `null`.
 *
 * @param target - Live table from `createOverrides()`.
 * @param patch - Plain object of known uniform-cadence keys.
 * @throws RangeError for a non-object, unknown or structural key, or an out-of-range value.
 */
export function assignOverrides(target: EnvelopeOverrides, patch: unknown): void {
	if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
		throw new RangeError('envelopeStyle.overrides must be a plain object');
	}
	const next: EnvelopeOverrides = { warmth: null, chroma: null };
	for (const [key, value] of Object.entries(patch)) {
		const name = checkedKey(key);
		next[name] = checkedValue(name, value);
	}
	Object.assign(target, next);
}

function checkedKey(key: string | symbol): keyof EnvelopeOverrides {
	if (typeof key === 'string' && Object.hasOwn(UNIFORM_RANGES, key)) {
		return key as keyof EnvelopeOverrides;
	}
	const name = String(key);
	if (STRUCTURAL_KEYS.has(name)) {
		throw new RangeError(`Override '${name}' is not uniform cadence; set it on the Envelope`);
	}
	throw new RangeError(`Unknown envelope override '${name}'`);
}

function checkedValue(key: keyof EnvelopeOverrides, value: unknown): number | null {
	if (value === null) return null;
	const [min, max] = UNIFORM_RANGES[key];
	if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
		throw new RangeError(`Override ${key} must be null or a finite number in [${min}, ${max}]`);
	}
	return value;
}
