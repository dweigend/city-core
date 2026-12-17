/** Owns authored block uses and derives a city from sibling Paths and optional Space. */

import { CityNode, defineKind } from '../city-node.ts';
import { findSceneChild } from '../city-scene.ts';
import { emptyPlanning, Paths, planning } from '../paths/paths.ts';
import { Space } from '../space/space.ts';
import { validateString } from '../value-validation.ts';
import {
	type BlockOverrides,
	type CityJSON,
	type CityMassingInputs,
	type CityOptions,
	readBlocks,
	readMassing,
	serializeMassing
} from './city-options.ts';
import { CityCache, type CitySnapshot } from './city-snapshot.ts';

/** Read-only consumer of the street plan and of Space's cell and ceiling queries. */
export class City extends CityNode {
	private overrides: BlockOverrides;
	private massingInputs?: CityMassingInputs;
	private readonly cache = new CityCache();

	/** Creates an empty detached city. Invalid uses, massing inputs or keys throw RangeError. */
	constructor(options: CityOptions = {}) {
		const blocks = readBlocks(options);
		const massing = readMassing(options);
		super(options, kind);
		this.overrides = blocks;
		this.massingInputs = massing;
	}

	/** Authored uses only. Read snapshot.blocks for the complete fitted result. */
	get blocks(): BlockOverrides {
		return this.overrides;
	}

	/** Active CPU building massing inputs, or undefined when preview placeholder massing is used. */
	get massing(): CityMassingInputs | undefined {
		return this.massingInputs;
	}

	/** Returns a stable empty snapshot without Paths. Never claims or edits Space cells. */
	get snapshot(): CitySnapshot {
		const siblings = this.parent?.children;
		const paths = siblings?.find((node) => node instanceof Paths) ?? findSceneChild(this, Paths);
		const space = siblings?.find((node) => node instanceof Space) ?? findSceneChild(this, Space);
		const reservations = paths?.[planning] ?? emptyPlanning();
		return this.cache.read(reservations, this.overrides, this.massingInputs, this.seed, space);
	}

	/** Replaces authored uses and optional CPU massing atomically. */
	override setValues(patch: CityOptions): this {
		const blocks = readBlocks(patch, this.overrides);
		const massing = readMassing(patch, this.massingInputs);
		const name = patch.name === undefined ? this.name : validateString('name', patch.name);
		if (name !== this.name && name && this.parent?.children.some((node) => node.name === name))
			throw new RangeError('name must be unique among siblings');
		if (blocks === this.overrides && massing === this.massingInputs && name === this.name)
			return this;
		this.overrides = blocks;
		this.massingInputs = massing;
		super.applyValue('name', name);
		this.emitChange();
		return this;
	}

	/** Saves overrides and optional massing without derived blocks, units, ports or occupancy. */
	override toJSON(): CityJSON {
		const uses = Object.keys(this.blocks).length ? { blocks: this.blocks } : {};
		const massing = this.massingInputs ? { massing: serializeMassing(this.massingInputs) } : {};
		return { ...super.toJSON(), kind, ...uses, ...massing };
	}
}

const kind = 'City';
defineKind(kind, (name, { kind, variation, children, ...fields }) => new City({ ...fields, name }));
