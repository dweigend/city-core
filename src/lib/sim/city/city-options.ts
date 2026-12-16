/** Validates complete replacements of locally authored land uses. */

import type { CityNodeJSON, CityNodeOptions } from '../city-node.ts';

/** Non-building uses by stable Grid key. Temporarily submerged addresses stay dormant. */
export type BlockOverrides = Readonly<Record<string, 'plaza' | 'open'>>;

/** Inputs to City. Each blocks patch replaces the previous set. */
export interface CityOptions extends CityNodeOptions {
	/** Omit a key to return that cell to its original use. */
	readonly blocks?: BlockOverrides;
}

/** Serialized overrides and common scene node metadata. */
export type CityJSON = CityNodeJSON & CityOptions & { readonly kind: 'City' };

export const defaults: BlockOverrides = Object.freeze({});

/** Copies caller-owned records. Equal replacements preserve the previous object identity. */
export function readBlocks(
	options: CityOptions,
	previous: BlockOverrides = defaults
): BlockOverrides {
	if (!options || typeof options !== 'object' || Array.isArray(options))
		throw new RangeError('City options must be an object');
	for (const key of Reflect.ownKeys(options)) {
		if (key !== 'name' && key !== 'blocks')
			throw new RangeError(`Unknown property City.${String(key)}`);
	}
	if (!Object.hasOwn(options, 'blocks')) return previous;
	return validateOverrides(options.blocks === undefined ? defaults : options.blocks, previous);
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
