/** Validates the authored inputs and shared world-Y datum for Space. */

import type { CityNodeJSON, CityNodeOptions } from '../city-node.ts';
import { type ValueSchema, validatePatch } from '../value-validation.ts';

export const spacePatterns = ['stack', 'voronoi3d', 'bcc', 'fcc'] as const;

/** Grid extrusion or one of the three volumetric site layouts. */
export type SpacePattern = (typeof spacePatterns)[number];

/** Resolved dimensions and generator controls for a zone. */
export interface SpaceInputs {
	/** Cell layout. */
	readonly pattern: SpacePattern;
	/** Extent above the highest ground vertex, in meters. */
	readonly height: number;
	/** Extent below the lowest ground vertex, in meters. */
	readonly depth: number;
	/** Distance between world-Y floor planes, in meters. Only the root sets it. */
	readonly floorHeight: number;
	/** Target spacing of volumetric sites, in meters. */
	readonly cellSize: number;
	/** Volumetric site jitter in [0, 1]. */
	readonly organic: number;
	/** Volumetric site weight spread in [0, 1]. */
	readonly weightSpread: number;
	/** Number of volumetric relaxation steps, an integer in [0, 20]. */
	readonly relaxSteps: number;
	/** Whether to slice volumetric cells on the shared floor planes. */
	readonly sliceFloors: boolean;
	/** Full Grid district key or unique path suffix. */
	readonly district?: string;
}

/** Optional authored inputs; unspecified dimensions use the root defaults. */
export type SpaceOptions = CityNodeOptions & Partial<SpaceInputs>;

/** Space node inputs and descendants, with geometry rebuilt on demand. */
export interface SpaceJSON extends CityNodeJSON, Partial<SpaceInputs> {
	readonly kind: 'Space';
}

/** Root extents and datum inherited by child zones. */
export type SpaceDatum = Pick<SpaceInputs, 'height' | 'depth' | 'floorHeight'>;

/** Flat extrusion and volumetric layout defaults. */
export const defaults: SpaceInputs = Object.freeze({
	pattern: 'stack',
	height: 40,
	depth: 0,
	floorHeight: 4,
	cellSize: 10,
	organic: 0.5,
	weightSpread: 0.25,
	relaxSteps: 2,
	sliceFloors: true
});

/** Maximum number of floor intervals in an authored height and depth. */
export const maxFloorsPerColumn = 1024;

/** Maximum generated cells per volumetric zone. */
export const maxCellsPerZone = 12000;

/** Validates authored fields. Explicit undefined clears a Space override. */
export function readSpaceOptions(input: unknown, previous: SpaceOptions = {}): SpaceOptions {
	if (!isRecord(input)) throw new RangeError('Space options must be a plain object');
	for (const key of Reflect.ownKeys(input)) {
		if (typeof key !== 'string' || (key !== 'pattern' && !Object.hasOwn(rules, key)))
			throw new RangeError(`Unknown property "${String(key)}" on Space`);
	}
	const { pattern, ...fields } = input;
	const checked = validatePatch(fields, rules, 'Space') as Omit<SpaceOptions, 'pattern'>;
	const retained = Object.fromEntries(
		Object.entries(previous).filter(
			([key]) => !Object.hasOwn(input, key) || input[key] !== undefined
		)
	);
	const parsedPattern = pattern === undefined ? {} : { pattern: readPattern(pattern) };
	const next: SpaceOptions = { ...retained, ...checked, ...parsedPattern };
	if (next.district !== undefined && !next.district.trim())
		throw new RangeError('district must be a non-empty path');
	if (next.floorHeight === 0) throw new RangeError('floorHeight must be greater than zero');
	if (next.cellSize === 0) throw new RangeError('cellSize must be greater than zero');
	return next;
}

/** Checks constraints that can be resolved before a Space is attached. */
export function validateDetachedSpace(inputs: SpaceOptions): void {
	// A named basement-only zone can inherit depth from its root when it is added.
	const inheritsBasement =
		inputs.height === 0 &&
		inputs.depth === undefined &&
		inputs.floorHeight === undefined &&
		Boolean(inputs.name || inputs.district);
	if (!inheritsBasement) resolveSpaceInputs(inputs);
}

/** Applies root defaults and checks the effective dimensions together. */
export function resolveSpaceInputs(
	inputs: SpaceOptions,
	datum: SpaceDatum = defaults
): SpaceInputs {
	const values = {
		...defaults,
		height: datum.height,
		depth: datum.depth,
		floorHeight: datum.floorHeight,
		...inputs
	};
	const extent = values.height + values.depth;
	validateExtent(extent);
	if (extent / values.floorHeight > maxFloorsPerColumn)
		throw new RangeError(`height + depth must span at most ${maxFloorsPerColumn} floors`);
	return values;
}

/** Keeps non-default inputs and overrides that differ from the inherited extent. */
export function changedSpaceInputs(
	inputs: Partial<SpaceInputs>,
	datum: SpaceDatum = defaults
): Partial<SpaceInputs> {
	const inherited = {
		...defaults,
		height: datum.height,
		depth: datum.depth,
		floorHeight: datum.floorHeight
	};
	return Object.fromEntries(
		Object.entries(inputs).filter(([field, value]) => {
			const key = field as keyof SpaceInputs;
			return value !== defaults[key] || value !== inherited[key];
		})
	);
}

const meters = { type: 'number', min: 0 } as const;
const fraction = { type: 'number', min: 0, max: 1 } as const;
const maxRelaxSteps = 20;
const rules = {
	name: { type: 'string' },
	height: meters,
	depth: meters,
	floorHeight: meters,
	cellSize: meters,
	organic: fraction,
	weightSpread: fraction,
	relaxSteps: { type: 'number', integer: true, min: 0, max: maxRelaxSteps },
	sliceFloors: { type: 'boolean' },
	district: { type: 'string' }
} as const satisfies ValueSchema;

function validateExtent(extent: number): void {
	if (!Number.isFinite(extent) || extent <= 0)
		throw new RangeError('height + depth must be finite and greater than zero');
}

function readPattern(value: unknown): SpacePattern {
	const pattern = spacePatterns.find((candidate) => candidate === value);
	if (pattern === undefined)
		throw new RangeError(`pattern must be one of ${spacePatterns.join(', ')}`);
	return pattern;
}

function isRecord(input: unknown): input is Record<string, unknown> {
	if (typeof input !== 'object' || input === null || Array.isArray(input)) return false;
	const prototype = Object.getPrototypeOf(input);
	return prototype === Object.prototype || prototype === null;
}
