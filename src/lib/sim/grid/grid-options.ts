/** Parses pattern-specific inputs and keeps explicit settings separate from derived defaults. */

import { validateNumber, validateString } from '../value-validation.ts';
import type { GridAdaptOptions, GridOptions, GridValues } from './pattern-options.ts';
import { tolerance } from './planar-geometry.ts';
import { readPolygons } from './polygons-pattern.ts';
import { readPoint, readRegion } from './region-validation.ts';

export type {
	BandsOptions,
	BandsValues,
	CartesianOptions,
	CartesianValues,
	ContourOptions,
	ContourValues,
	GridAdaptOptions,
	GridOptions,
	GridPatch,
	GridValues,
	HexOptions,
	HexValues,
	PolarOptions,
	PolarValues,
	PolygonsOptions,
	PolygonsValues,
	QuadOptions,
	QuadValues,
	SquareOptions,
	SquareValues,
	TriangleOptions,
	TriangleValues,
	VoronoiOptions,
	VoronoiValues
} from './pattern-options.ts';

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
	cartesian: { pattern: 'cartesian', rotation: 0, cellDepth: undefined },
	bands: { pattern: 'bands', rotation: 0 },
	contour: { pattern: 'contour', rotation: 0 },
	polar: { pattern: 'polar', rotation: 0, sectors: 16, origin: Object.freeze([0, 0] as const) },
	quad: { pattern: 'quad', organic: 0, relaxSteps: 12 },
	voronoi: { pattern: 'voronoi', organic: 0.7, relaxSteps: 2 },
	polygons: { pattern: 'polygons', organic: 0.75, relaxSteps: 4, polygons: undefined },
	minSectors: 3,
	maxSectors: 64,
	maxRelaxSteps: 20
} as const;

/** Validates an entire update before publication. Switching pattern drops inactive fields. */
export function readGridOptions(input: unknown, previous: GridOptions = {}): GridOptions {
	if (!isRecord(input)) throw new RangeError('Grid options must be a plain object');
	const pattern = Object.hasOwn(input, 'pattern') ? input.pattern : (previous.pattern ?? 'square');
	if (!isPattern(pattern)) throw new RangeError('Grid pattern must name a supported layout');
	const allowed = {
		name: '',
		adapt: undefined,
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
	if (fields.adapt === undefined) delete fields.adapt;
	return fields as GridOptions;
}

/** Resolves only the active pattern's defaults for mesh generation and getters. */
export function resolveGridValues(inputs: GridOptions): GridValues {
	const region = inputs.region ?? defaults.region;
	const common = { region, cellSize: defaults.cellSize };
	switch (inputs.pattern) {
		case 'polygons':
			return { ...common, ...defaults.polygons, ...inputs };
		case 'voronoi':
			return { ...common, ...defaults.voronoi, ...inputs };
		case 'quad':
			return { ...common, ...defaults.quad, ...inputs };
		case 'triangle':
			return { ...common, ...defaults.triangle, ...inputs };
		case 'hex':
			return { ...common, ...defaults.hex, ...inputs };
		case 'cartesian': {
			const cellSize = inputs.cellSize ?? defaults.cellSize;
			return {
				...common,
				...defaults.cartesian,
				...inputs,
				cellSize,
				cellDepth: inputs.cellDepth ?? cellSize
			};
		}
		case 'bands':
			return { ...common, ...defaults.bands, ...inputs };
		case 'contour':
			return { ...common, ...defaults.contour, ...inputs };
		case 'polar':
			return { ...common, ...defaults.polar, ...inputs };
		default:
			return { ...common, ...defaults.square, ...inputs };
	}
}

const RULES = {
	cellSize: { type: 'number', min: tolerance },
	cellDepth: { type: 'number', min: tolerance },
	rotation: { type: 'number' },
	sectors: { type: 'number', min: defaults.minSectors, max: defaults.maxSectors, integer: true },
	organic: { type: 'number', min: 0, max: 1 },
	relaxSteps: { type: 'number', min: 0, max: defaults.maxRelaxSteps, integer: true }
} as const;

const PATTERNS: ReadonlySet<string> = new Set<GridValues['pattern']>([
	'square',
	'triangle',
	'hex',
	'cartesian',
	'bands',
	'contour',
	'polar',
	'quad',
	'voronoi',
	'polygons'
]);

function isPattern(value: unknown): value is GridValues['pattern'] {
	return typeof value === 'string' && PATTERNS.has(value);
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
		case 'adapt':
			return readAdapt(value);
		case 'name':
			return validateString(key, value);
		case 'polygons':
			return readPolygons(value);
		case 'region':
			return readRegion(value);
		case 'origin':
			return readPoint(value, key);
		case 'cellSize':
		case 'cellDepth':
		case 'rotation':
		case 'sectors':
		case 'organic':
		case 'relaxSteps':
			return validateNumber(key, value, RULES[key]);
		default:
			throw new RangeError(`Unknown Grid property "${key}"`);
	}
}

/** A patch replaces this object. Empty settings restore the original planar mesh. */
function readAdapt(value: unknown): GridAdaptOptions | undefined {
	if (!isRecord(value)) throw new RangeError('Grid adapt must be a plain object');
	for (const key of Reflect.ownKeys(value)) {
		if (key !== 'terrain' && key !== 'shore' && key !== 'maxGrade') {
			throw new RangeError(`Unknown Grid adapt property "${String(key)}"`);
		}
	}
	const { terrain = 'none', shore = 'none', maxGrade } = value;
	if (terrain !== 'none' && terrain !== 'height')
		throw new RangeError('adapt.terrain must be none or height');
	if (shore !== 'none' && shore !== 'morph' && shore !== 'clip')
		throw new RangeError('adapt.shore must be none, morph or clip');
	const inputs: GridAdaptOptions = {
		...(terrain === 'height' && { terrain }),
		...(shore !== 'none' && { shore }),
		...(maxGrade !== undefined && {
			maxGrade: validateNumber('adapt.maxGrade', maxGrade, { type: 'number', min: 0 })
		})
	};
	return Object.keys(inputs).length ? Object.freeze(inputs) : undefined;
}
