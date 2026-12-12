/** Parses pattern-specific inputs and keeps explicit settings separate from derived defaults. */

import type { CityNodeOptions } from '../city-node.ts';
import { validateNumber, validateString } from '../value-validation.ts';
import { type Ring, tolerance } from './planar-geometry.ts';
import { readRegion } from './region-validation.ts';

type CommonOptions = CityNodeOptions & {
	/** Target spacing in meters, at least 1e-8 and subject to mesh size limits. */
	readonly cellSize?: number;
	/** Simple XZ polygon in meters, optionally closed, clipped to its parent. */
	readonly region?: Ring;
};

export type SquareOptions = CommonOptions & {
	/** Regular lattice clipped to the district. */
	readonly pattern?: 'square';
	/** Rotation about the origin in radians. */
	readonly rotation?: number;
};

export type QuadOptions = CommonOptions & {
	/** Flexible quadrilateral layout with a fixed district boundary. */
	readonly pattern: 'quad';
	/** Strength of seeded interior variation in [0, 1]. */
	readonly organic?: number;
	/** Number of smoothing passes, an integer in [0, 20]. */
	readonly relaxSteps?: number;
};

export type GridOptions = SquareOptions | QuadOptions;
export type GridPatch = SquareOptions | Partial<QuadOptions>;
export type SquareValues = Required<Omit<SquareOptions, 'name'>>;
export type QuadValues = Required<Omit<QuadOptions, 'name'>>;
export type GridValues = SquareValues | QuadValues;

export const defaults = {
	cellSize: 10,
	region: readRegion([
		[-90, -70],
		[90, -70],
		[90, 70],
		[-90, 70]
	]),
	square: { pattern: 'square', rotation: 0 },
	quad: { pattern: 'quad', organic: 0, relaxSteps: 12 },
	maxRelaxSteps: 20
} as const;

/** Validates an entire update before publication. Switching pattern drops inactive fields. */
export function readGridOptions(input: unknown, previous: GridOptions = {}): GridOptions {
	if (!isRecord(input)) throw new RangeError('Grid options must be a plain object');
	const pattern = Object.hasOwn(input, 'pattern') ? input.pattern : (previous.pattern ?? 'square');
	if (pattern !== 'quad' && pattern !== 'square') {
		throw new RangeError('Grid pattern must be "quad" or "square"');
	}
	const allowed = {
		name: '',
		cellSize: defaults.cellSize,
		region: defaults.region,
		...defaults[pattern]
	};
	const fields: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(previous)) {
		if (Object.hasOwn(allowed, key)) fields[key] = value;
	}
	for (const key of Reflect.ownKeys(input)) {
		if (typeof key !== 'string' || !Object.hasOwn(allowed, key)) {
			throw new RangeError(`Unknown ${pattern} property "${String(key)}" on Grid`);
		}
		fields[key] = readField(key, input[key]);
	}
	return fields as GridOptions;
}

/** Resolves only the active pattern's defaults for mesh generation and getters. */
export function resolveGridValues(inputs: GridOptions): GridValues {
	const common = { region: defaults.region, cellSize: defaults.cellSize };
	if (inputs.pattern === 'quad') return { ...common, ...defaults.quad, ...inputs };
	return { ...common, ...defaults.square, ...inputs };
}

const RULES = {
	cellSize: { type: 'number', min: tolerance },
	rotation: { type: 'number' },
	organic: { type: 'number', min: 0, max: 1 },
	relaxSteps: { type: 'number', min: 0, max: defaults.maxRelaxSteps, integer: true }
} as const;

function isRecord(input: unknown): input is Record<string, unknown> {
	if (typeof input !== 'object' || input === null || Array.isArray(input)) return false;
	const prototype = Object.getPrototypeOf(input);
	return prototype === Object.prototype || prototype === null;
}

function readField(key: string, value: unknown): unknown {
	switch (key) {
		case 'pattern':
			return value;
		case 'name':
			return validateString(key, value);
		case 'region':
			return readRegion(value);
		case 'cellSize':
		case 'rotation':
		case 'organic':
		case 'relaxSteps':
			return validateNumber(key, value, RULES[key]);
		default:
			throw new RangeError(`Unknown Grid property "${key}"`);
	}
}
