/** Defines the style coordinates, Envelope grammar and reusable geometry storage. */

import type { Scope } from '../envelope/envelope-scope.ts';
import type { RuleMap } from '../envelope/grammar-rules.ts';
import type { CellPose } from './spectrum-pose.ts';

/** Continuous coordinates for geometry and live shading. */
export interface SpectrumParams {
	/** Floor and bay pitch in meters. */
	cellScale: number;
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
	/** Seeded cell-to-cell variation. */
	variation: number;
	/** Live saturation of the mineral and lining colors. */
	chroma: number;
}

/** Inclusive coordinate bounds. */
export const SPECTRUM_RANGES = {
	cellScale: [1.2, 4.5],
	stagger: [0, 1],
	relief: [-1, 1],
	taper: [0, 1],
	hollow: [0, 1],
	round: [0, 1],
	turn: [0, 1],
	bend: [-1, 1],
	gap: [0, 0.35],
	variation: [0, 1],
	chroma: [0, 1]
} as const satisfies Record<keyof SpectrumParams, readonly [number, number]>;

const KEYS = Object.keys(SPECTRUM_RANGES) as (keyof SpectrumParams)[];

function coordinates(values: readonly number[]): Readonly<SpectrumParams> {
	return Object.freeze(
		Object.fromEntries(KEYS.map((key, i) => [key, values[i]]))
	) as Readonly<SpectrumParams>;
}

/** Authored positions in the continuous spectrum. */
export const SPECTRUM_PRESETS = Object.freeze({
	'monolith-pods': coordinates([3.2, 0.82, 0.86, 0.48, 0, 0, 0.32, 0, 0.035, 0.28, 0.04]),
	'carved-pastel': coordinates([3.4, 0.34, -0.91, 0.94, 0.22, 0, 0.78, 0, 0.045, 0.75, 0.9]),
	'angled-hoods': coordinates([3.05, 0.62, 0.73, 0.19, 0.85, 0, 0.35, 0, 0.22, 0.6, 0.76]),
	'spike-skin': coordinates([1.85, 0.12, 0.98, 1, 0, 0, 0.21, 0, 0.065, 0, 0.12]),
	'slit-coffers': coordinates([2.35, 0.62, -0.42, 0.34, 0.49, 0, 0.23, 0, 0.12, 0.42, 0.38]),
	'radial-tubes': coordinates([2.2, 0.16, 0.91, 0.07, 0.97, 0, 0.24, 0, 0.28, 0.36, 0.87]),
	'porthole-shell': coordinates([2.35, 0, -0.58, 0.56, 0.8, 1, 0, 0, 0.03, 0.16, 0.48]),
	'wedge-balconies': coordinates([2.35, 0, 0.78, 0.06, 0.78, 0, 0.94, 0, 0.08, 0.65, 0.42]),
	'bent-pods': coordinates([3.1, 0.35, 0.92, 0.14, 0.84, 0.68, 0, 0.78, 0.1, 0.12, 0.82])
});

/** Stable name of a Spectrum preset. */
export type SpectrumPresetName = keyof typeof SPECTRUM_PRESETS;

/** Default coordinates for a new Spectrum plan. */
export const SPECTRUM_DEFAULTS = SPECTRUM_PRESETS['monolith-pods'];

/** Volume-independent tiling rules for authored Envelope walls and roofs. */
export const SPECTRUM_RULES: RuleMap = {
	Wall: {
		repeat: 'y',
		stations: true,
		index: 'floor',
		parts: [['Floor', { attr: 'floorHeight' }]]
	},
	Roof: { repeat: 'y', index: 'floor', parts: [['Floor', { attr: 'floorHeight' }]] },
	Floor: {
		repeat: 'x',
		index: 'bay',
		margin: 'Bay',
		stagger: { param: 'staggerShift' },
		parts: [['Bay', { param: 'bayWidth' }]]
	},
	Bay: { part: 'spectrum' }
};

/** Ready-to-apply Envelope options. */
export interface SpectrumPlan {
	readonly floorHeight: number;
	readonly params: Readonly<SpectrumParams & { bayWidth: number; staggerShift: number }>;
	readonly rules: RuleMap;
}

/** Validates a coordinate patch, including unknown keys. */
export function validateSpectrumParams(input: unknown): asserts input is Partial<SpectrumParams> {
	if (!input || typeof input !== 'object' || Array.isArray(input))
		throw new RangeError('Spectrum params must be an object');
	for (const [key, value] of Object.entries(input)) {
		if (!Object.hasOwn(SPECTRUM_RANGES, key))
			throw new RangeError(`Unknown Spectrum coordinate '${key}'`);
		const [min, max] = SPECTRUM_RANGES[key as keyof SpectrumParams];
		if (!Number.isFinite(value) || value < min || value > max)
			throw new RangeError(`Spectrum ${key} must be in [${min}, ${max}]`);
	}
}

/** Extracts Spectrum coordinates from Envelope attributes, falling back to defaults. */
export function extractSpectrumParams(
	input: Readonly<Record<string, unknown>>
): Readonly<SpectrumParams> {
	const params = { ...SPECTRUM_DEFAULTS };
	for (const key of KEYS) if (Object.hasOwn(input, key)) params[key] = input[key] as number;
	validateSpectrumParams(params);
	return params;
}

/** Resolves a preset or coordinate patch into an Envelope grammar plan. */
export function resolveSpectrum(
	input: SpectrumPresetName | Partial<SpectrumParams> = {}
): SpectrumPlan {
	const patch = typeof input === 'string' ? SPECTRUM_PRESETS[input] : input;
	if (typeof input === 'string' && !Object.hasOwn(SPECTRUM_PRESETS, input))
		throw new RangeError(`Unknown Spectrum preset '${input}'`);
	validateSpectrumParams(patch);
	const params = { ...SPECTRUM_DEFAULTS, ...patch };
	const { cellScale, stagger } = params;
	return {
		floorHeight: cellScale,
		params: { ...params, bayWidth: cellScale, staggerShift: 0.5 * stagger * cellScale },
		rules: SPECTRUM_RULES
	};
}

/** Matches meridian pitch within the supported sphere station range. */
export function sphereRings(radius: number, cellScale: number): number {
	return Math.min(48, Math.max(10, Math.round((Math.PI * radius) / cellScale)));
}

/** Affine metric depth limit in a scope's tangent plane. */
export type ClearancePlane = readonly [u: number, v: number, offset: number];
/** Independent limits for negative and positive relief. */
export interface Clearance {
	readonly inward: readonly ClearancePlane[];
	readonly outward: readonly ClearancePlane[];
}
/** Stable metric inputs and six keyed samples in [0, 1) per cell. */
export interface CellContext {
	readonly scope: Scope;
	readonly radius: number;
	readonly clearance: Clearance;
	readonly activation: number;
	readonly handedness: number;
	readonly drift: number;
	readonly accent: number;
	readonly mineral: number;
	readonly lining: number;
}

/** Caller-owned indexed output and reusable per-cell scratch storage. */
export interface SpectrumBuffers {
	readonly positions: Float32Array;
	readonly normals: Float32Array;
	readonly toneMeta: Float32Array;
	readonly cellMeta: Float32Array;
	readonly indices: Uint32Array;
	readonly contours: Float64Array;
	readonly tones: Float64Array;
	readonly pose: CellPose;
}

/** Samples per closed contour. */
export const SLOTS = 20;
/** Subdivisions for a curved sweep. */
export const CURVED_STATIONS = 5;
/** Inward sweep and lining depth limit in meters. */
export const MAX_INWARD_DEPTH = 1.35;
/** Center depth relative to the sweep reach at full tilt. */
export const LIP_DEPTH_SHARE = 0.57;
