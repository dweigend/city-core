/** Validates complete replacements of locally authored land uses and optional CPU massing. */

import type { CityNodeJSON, CityNodeOptions } from '../city-node.ts';
import { validateNumber } from '../value-validation.ts';

/** Non-building uses by stable Grid key. Temporarily submerged addresses stay dormant. */
export type BlockOverrides = Readonly<Record<string, 'plaza' | 'open'>>;

/** Authored inputs for CPU building massing and derived unit ports. */
export interface CityMassingOptions {
	/** Fallback story height in meters when Space is absent, in [2.5, 8]. Defaults to 4. */
	readonly floorHeight?: number;
	/** Minimum story count per built piece, integer in [1, 40]. Defaults to 2. */
	readonly minFloors?: number;
	/** Maximum story count per built piece, integer in [minFloors, 40]. Defaults to 12. */
	readonly maxFloors?: number;
	/** Step upper tiers inward to create terrace ledges on taller units. Defaults to true. */
	readonly setbacks?: boolean;
}

/** Resolved CPU building massing parameters. */
export interface CityMassingInputs {
	readonly floorHeight: number;
	readonly minFloors: number;
	readonly maxFloors: number;
	readonly setbacks: boolean;
}

/** Inputs to City. Each blocks or massing patch replaces the previous value. */
export interface CityOptions extends CityNodeOptions {
	/** Omit a key to return that cell to its original use. */
	readonly blocks?: BlockOverrides;
	/** Enables deterministic CPU building tiers and docking ports when set. */
	readonly massing?: CityMassingOptions;
}

/** Serialized overrides, optional massing inputs, and common scene node metadata. */
export type CityJSON = CityNodeJSON & CityOptions & { readonly kind: 'City' };

export const defaults: BlockOverrides = Object.freeze({});

export const massingDefaults: CityMassingInputs = Object.freeze({
	floorHeight: 4,
	minFloors: 2,
	maxFloors: 12,
	setbacks: true
});

const massingKeys = new Set(['floorHeight', 'minFloors', 'maxFloors', 'setbacks']);

/** Copies caller-owned records. Equal replacements preserve the previous object identity. */
export function readBlocks(
	options: CityOptions,
	previous: BlockOverrides = defaults
): BlockOverrides {
	checkCityObject(options);
	if (!Object.hasOwn(options, 'blocks')) return previous;
	return validateOverrides(options.blocks === undefined ? defaults : options.blocks, previous);
}

/** Validates optional CPU massing inputs. Explicit undefined disables massing. */
export function readMassing(
	options: CityOptions,
	previous?: CityMassingInputs
): CityMassingInputs | undefined {
	checkCityObject(options);
	if (!Object.hasOwn(options, 'massing')) return previous;
	if (options.massing === undefined) return undefined;
	return validateMassing(options.massing, previous);
}

/** Serializes only non-default massing fields while preserving an active empty object. */
export function serializeMassing(massing: CityMassingInputs): CityMassingOptions {
	const saved: Record<string, number | boolean> = {};
	if (massing.floorHeight !== massingDefaults.floorHeight) saved.floorHeight = massing.floorHeight;
	if (massing.minFloors !== massingDefaults.minFloors) saved.minFloors = massing.minFloors;
	if (massing.maxFloors !== massingDefaults.maxFloors) saved.maxFloors = massing.maxFloors;
	if (massing.setbacks !== massingDefaults.setbacks) saved.setbacks = massing.setbacks;
	return saved;
}

function checkCityObject(options: CityOptions): void {
	if (!options || typeof options !== 'object' || Array.isArray(options))
		throw new RangeError('City options must be an object');
	for (const key of Reflect.ownKeys(options)) {
		if (key !== 'name' && key !== 'blocks' && key !== 'massing')
			throw new RangeError(`Unknown property City.${String(key)}`);
	}
}

function validateOverrides(blocks: BlockOverrides, previous: BlockOverrides): BlockOverrides {
	if (!blocks || typeof blocks !== 'object' || Array.isArray(blocks))
		throw new RangeError('blocks must be a record of cell keys');
	const prototype = Object.getPrototypeOf(blocks);
	if (prototype !== Object.prototype && prototype !== null)
		throw new RangeError('blocks must be a plain record');
	const keys = Reflect.ownKeys(blocks);
	let changed = keys.length !== Object.keys(previous).length;
	for (const key of keys) {
		if (!key || typeof key !== 'string') throw new RangeError('blocks requires nonempty cell keys');
		const role = blocks[key];
		if (role !== 'open' && role !== 'plaza')
			throw new RangeError(`blocks.${key} must be open or plaza`);
		if (previous[key] !== role) changed = true;
	}
	return changed ? Object.freeze({ ...blocks }) : previous;
}

function validateMassing(
	input: CityMassingOptions,
	previous?: CityMassingInputs
): CityMassingInputs {
	if (!input || typeof input !== 'object' || Array.isArray(input))
		throw new RangeError('massing must be an object');
	for (const key of Reflect.ownKeys(input)) {
		if (typeof key !== 'string' || !massingKeys.has(key))
			throw new RangeError(`Unknown property City.massing.${String(key)}`);
	}
	const floorHeight = readFloorHeight(input.floorHeight);
	const { minFloors, maxFloors } = readFloorRange(input.minFloors, input.maxFloors);
	const setbacks = input.setbacks ?? massingDefaults.setbacks;
	if (typeof setbacks !== 'boolean') throw new RangeError('massing.setbacks must be a boolean');
	const unchanged =
		previous &&
		previous.floorHeight === floorHeight &&
		previous.minFloors === minFloors &&
		previous.maxFloors === maxFloors &&
		previous.setbacks === setbacks;
	return unchanged ? previous : Object.freeze({ floorHeight, minFloors, maxFloors, setbacks });
}

function readFloorHeight(value: number | undefined): number {
	if (value === undefined) return massingDefaults.floorHeight;
	return validateNumber('massing.floorHeight', value, { type: 'number', min: 2.5, max: 8 });
}

function readFloorRange(
	minValue: number | undefined,
	maxValue: number | undefined
): { readonly minFloors: number; readonly maxFloors: number } {
	const minFloors =
		minValue === undefined
			? massingDefaults.minFloors
			: validateNumber('massing.minFloors', minValue, {
					type: 'number',
					min: 1,
					max: 40,
					integer: true
				});
	const maxFloors =
		maxValue === undefined
			? Math.max(minFloors, massingDefaults.maxFloors)
			: validateNumber('massing.maxFloors', maxValue, {
					type: 'number',
					min: minFloors,
					max: 40,
					integer: true
				});
	return { minFloors, maxFloors };
}
