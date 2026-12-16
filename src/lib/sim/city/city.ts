/** Owns authored block uses and derives a city from sibling Paths and optional Space. */

import { CityNode, defineKind } from '../city-node.ts';
import { emptyPlanning, Paths, planning } from '../paths/paths.ts';
import { hashSeed } from '../seeded-random.ts';
import { Space } from '../space/space.ts';
import { validateString } from '../value-validation.ts';
import {
	type BlockOverrides,
	type CityJSON,
	type CityOptions,
	readBlocks
} from './city-options.ts';
import { CityCache, type CitySnapshot } from './city-snapshot.ts';

/** Read-only consumer of the street plan and of Space's cell and ceiling queries. */
export class City extends CityNode {
	private overrides: BlockOverrides;
	private readonly cache = new CityCache();

	/** Creates an empty detached city. Invalid uses or keys throw RangeError. */
	constructor(options: CityOptions = {}) {
		const blocks = readBlocks(options);
		super(options, kind);
		this.overrides = blocks;
	}

	override get seed(): number {
		const seed = hashSeed(this.parent?.seed ?? this.ownSeed, 'city', this.name);
		return this.rerollCount ? hashSeed(seed, 'reroll', this.rerollCount) : seed;
	}

	/** Authored uses only. Read snapshot.blocks for the complete fitted result. */
	get blocks(): BlockOverrides {
		return this.overrides;
	}

	/** Returns a stable empty snapshot without Paths. Never claims or edits Space cells. */
	get snapshot(): CitySnapshot {
		const siblings = this.parent?.children;
		const paths = siblings?.find((node) => node instanceof Paths);
		const space = siblings?.find((node) => node instanceof Space);
		const reservations = paths?.[planning] ?? emptyPlanning();
		return this.cache.read(reservations, this.overrides, this.seed, space);
	}

	/** Replaces the authored uses atomically. An empty record restores all original uses. */
	override setValues(patch: CityOptions): this {
		const blocks = readBlocks(patch, this.overrides);
		const name = patch.name === undefined ? this.name : validateString('name', patch.name);
		if (name !== this.name && name && this.parent?.children.some((node) => node.name === name))
			throw new RangeError('name must be unique among siblings');
		if (blocks === this.overrides && name === this.name) return this;
		this.overrides = blocks;
		super.applyValue('name', name);
		this.emitChange();
		return this;
	}

	/** Saves overrides without derived blocks, reservations, occupancy or timing data. */
	override toJSON(): CityJSON {
		const uses = Object.keys(this.blocks).length ? { blocks: this.blocks } : {};
		return { ...super.toJSON(), kind, ...uses };
	}
}

const kind = 'City';
defineKind(kind, (name, { kind, variation, children, ...fields }) => new City({ ...fields, name }));
