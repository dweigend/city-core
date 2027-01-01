/** Dresses the units of a City in facades. Owns their designs only; City never knows it (A1, A2). */

import { City } from '../city/city.ts';
import { massingDefaults } from '../city/city-options.ts';
import { CityNode, defineKind } from '../city-node.ts';
import { findSceneChild } from '../city-scene.ts';
import type { Envelope } from '../envelope/envelope.ts';
import type { EnvelopeAttributes } from '../envelope/envelope-scope.ts';
import type { Palette, RuleMap } from '../envelope/grammar-rules.ts';
import { Space } from '../space/space.ts';
import {
	type BuildingStyleRule,
	type BuildingsInputs,
	type BuildingsJSON,
	type BuildingsOptions,
	readInputs,
	serializeInputs
} from './buildings-options.ts';
import { UnitEnvelopes } from './unit-envelopes.ts';

/**
 * Derives one `Envelope` per unit of the City next to it, or else of its scene. Takes a grammar as
 * it stands: `new Buildings(grammars.historic.resolve('berliner-gruenderzeit'))`.
 */
export class Buildings extends CityNode {
	private inputs: BuildingsInputs;
	private readonly derived = new UnitEnvelopes();

	/**
	 * Creates a detached node.
	 *
	 * @throws RangeError for unknown keys or any design that its facade grammar rejects.
	 */
	constructor(options: BuildingsOptions = {}) {
		const inputs = readInputs(options);
		super({ name: options.name }, kind);
		this.inputs = inputs;
	}

	/** Facade grammar of the default design, or `undefined` for bare volumes or rules. */
	get facade(): string | undefined {
		return this.inputs.design.facade;
	}

	get params(): EnvelopeAttributes {
		return this.inputs.design.params;
	}

	get rules(): RuleMap {
		return this.inputs.design.rules;
	}

	get surfaces(): Palette {
		return this.inputs.design.surfaces;
	}

	get roofs(): boolean {
		return this.inputs.design.roofs;
	}

	/** Authored exceptions to the default design, without default values. */
	get styles(): readonly BuildingStyleRule[] {
		return serializeInputs(this.inputs).styles ?? [];
	}

	/** City whose units this node dresses, or `undefined` without one. */
	get city(): City | undefined {
		const sibling = this.parent?.children.find((node) => node instanceof City);
		return sibling ?? findSceneChild(this, City);
	}

	/**
	 * One detached Envelope per unit, named after `unit.key`, in City order. Derived on read from the
	 * current City, so it follows every edit below (A4), and never saved (A3). Do not edit them: this
	 * node updates the same objects. Empty without `City.massing`.
	 */
	get envelopes(): readonly Envelope[] {
		const { city, inputs, seed } = this;
		const units = city?.snapshot.units ?? NO_UNITS;
		return this.derived.read({ units, floorHeight: storeyHeight(city), inputs, seed });
	}

	/**
	 * Applies a validated patch and emits one change, or none for equal values. Absent fields stay;
	 * `facade: undefined` clears the grammar.
	 *
	 * @throws RangeError for an invalid patch, which changes nothing.
	 */
	override setValues(patch: BuildingsOptions): this {
		const inputs = readInputs(patch, this.inputs);
		const name = this.checkedName(patch.name);
		if (inputs === this.inputs && name === this.name) return this;
		this.inputs = inputs;
		super.applyValue('name', name);
		this.emitChange();
		return this;
	}

	/** Saves the authored designs only (A3). */
	override toJSON(): BuildingsJSON {
		return { ...super.toJSON(), kind, ...serializeInputs(this.inputs) };
	}

	/** Restores a validated `Buildings` node from JSON. */
	static override fromJSON(json: unknown): Buildings {
		return CityNode.restore(json, kind) as Buildings;
	}
}

/** City stacks its units on the floor planes of a Space and uses its own spacing without one. */
function storeyHeight(city?: City): number {
	const sibling = city?.parent?.children.find((node) => node instanceof Space);
	const space = sibling ?? (city && findSceneChild(city, Space));
	return space?.floorHeight ?? city?.massing?.floorHeight ?? massingDefaults.floorHeight;
}

const NO_UNITS = Object.freeze([]);
const kind = 'Buildings';
defineKind(kind, (name, { kind, variation, children, ...fields }) => {
	return new Buildings({ ...fields, name });
});
