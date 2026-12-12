/** Parses pattern-specific inputs and keeps explicit settings separate from derived defaults. */

import type { CityNodeOptions } from '../city-node.ts';
import { validateNumber, validateString } from '../value-validation.ts';
import { type Ring, tolerance } from './planar-geometry.ts';
import { defaultPolygons, readPolygons } from './polygons-pattern.ts';
import { readRegion } from './region-validation.ts';

type CommonOptions = CityNodeOptions & {
	/** Target spacing in meters, at least 1e-8 and subject to mesh size limits. */
	readonly cellSize?: number;
	/** Simple XZ polygon in meters, optionally closed, clipped to its parent. */
	readonly region?: Ring;
};

type LatticeOptions = CommonOptions & {
	/** Rotation about the origin in radians. */
	readonly rotation?: number;
};

export type SquareOptions = LatticeOptions & {
	/** Square lattice with cellSize as its edge length. */
	readonly pattern?: 'square';
};

export type TriangleOptions = LatticeOptions & {
	/** Equilateral triangles with cellSize as their edge length. */
	readonly pattern: 'triangle';
};

export type HexOptions = LatticeOptions & {
	/** Regular hexagons with cellSize as the spacing between adjacent centers. */
	readonly pattern: 'hex';
};

export type QuadOptions = CommonOptions & {
	/** Flexible quadrilateral layout with a fixed district boundary. */
	readonly pattern: 'quad';
	/** Strength of seeded interior variation in [0, 1]. */
	readonly organic?: number;
	/** Number of smoothing passes, an integer in [0, 20]. */
	readonly relaxSteps?: number;
};

export type VoronoiOptions = CommonOptions & {
	/** Nearest-site cells clipped to the district. */
	readonly pattern: 'voronoi';
	/** Fraction of seeded site jitter in [0, 1], default 0.7. */
	readonly organic?: number;
	/** Lloyd iterations, an integer in [0, 20], default 2. */
	readonly relaxSteps?: number;
};

export type PolygonsOptions = Omit<CommonOptions, 'cellSize'> & {
	/** Authored parcels clipped to the district. */
	readonly pattern: 'polygons';
	/** Nonempty simple XZ rings in meters with disjoint interiors. Gaps are allowed. */
	readonly polygons?: readonly Ring[];
};

export type GridOptions =
	| SquareOptions
	| TriangleOptions
	| HexOptions
	| QuadOptions
	| VoronoiOptions
	| PolygonsOptions;
export type GridPatch = Partial<GridOptions>;
export type SquareValues = Required<Omit<SquareOptions, 'name'>>;
export type TriangleValues = Required<Omit<TriangleOptions, 'name'>>;
export type HexValues = Required<Omit<HexOptions, 'name'>>;
export type QuadValues = Required<Omit<QuadOptions, 'name'>>;
export type VoronoiValues = Required<Omit<VoronoiOptions, 'name'>>;
export type PolygonsValues = Required<Omit<PolygonsOptions, 'name'>>;
export type GridValues =
	| SquareValues
	| TriangleValues
	| HexValues
	| QuadValues
	| VoronoiValues
	| PolygonsValues;

export const defaults = {
	cellSize: 10,
	region: readRegion([
		[-90, -70],
		[90, -70],
		[90, 70],
		[-90, 70]
	]),
	square: { pattern: 'square', rotation: 0 },
	triangle: { pattern: 'triangle', rotation: 0 },
	hex: { pattern: 'hex', rotation: 0 },
	quad: { pattern: 'quad', organic: 0, relaxSteps: 12 },
	voronoi: { pattern: 'voronoi', organic: 0.7, relaxSteps: 2 },
	polygons: { pattern: 'polygons', polygons: undefined },
	maxRelaxSteps: 20
} as const;

/** Validates an entire update before publication. Switching pattern drops inactive fields. */
export function readGridOptions(input: unknown, previous: GridOptions = {}): GridOptions {
	if (!isRecord(input)) throw new RangeError('Grid options must be a plain object');
	const pattern = Object.hasOwn(input, 'pattern') ? input.pattern : (previous.pattern ?? 'square');
	if (!isPattern(pattern)) throw new RangeError('Grid pattern must name a supported layout');
	const allowed = {
		name: '',
		...(pattern !== 'polygons' && { cellSize: defaults.cellSize }),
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
	const region = inputs.region ?? defaults.region;
	if (inputs.pattern === 'polygons') {
		return { ...inputs, region, polygons: inputs.polygons ?? defaultPolygons(region) };
	}
	const common = { region, cellSize: defaults.cellSize };
	if (inputs.pattern === 'voronoi') return { ...common, ...defaults.voronoi, ...inputs };
	if (inputs.pattern === 'quad') return { ...common, ...defaults.quad, ...inputs };
	if (inputs.pattern === 'triangle') return { ...common, ...defaults.triangle, ...inputs };
	if (inputs.pattern === 'hex') return { ...common, ...defaults.hex, ...inputs };
	return { ...common, ...defaults.square, ...inputs };
}

const RULES = {
	cellSize: { type: 'number', min: tolerance },
	rotation: { type: 'number' },
	organic: { type: 'number', min: 0, max: 1 },
	relaxSteps: { type: 'number', min: 0, max: defaults.maxRelaxSteps, integer: true }
} as const;

function isPattern(value: unknown): value is GridValues['pattern'] {
	return (
		value === 'square' ||
		value === 'triangle' ||
		value === 'hex' ||
		value === 'quad' ||
		value === 'voronoi' ||
		value === 'polygons'
	);
}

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
		case 'polygons':
			return readPolygons(value);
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
