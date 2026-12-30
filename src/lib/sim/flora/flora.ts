/**
 * Owns the greening of all buildings in a scene: climbers, hanging strands, roofs, street trees,
 * pioneers and eco-hardware. It reads its sibling Envelopes and never changes them (A1).
 */

import { CityNode, defineKind } from '../city-node.ts';
import { Envelope } from '../envelope/envelope.ts';
import { type ValueSchema, validatePatch } from '../value-validation.ts';
import { type LayerGrowth, layerGrowth } from './ecology/timeline.ts';
import {
	authoredInputs,
	defaults,
	type FloraInputs,
	type FloraJSON,
	type FloraOptions,
	floraSchema
} from './flora-options.ts';
import { type FloraPlan, FloraPlanner } from './flora-plan.ts';

/** Urban greening layer. Add it to a `CityScene` next to the Envelopes that it should green. */
export class Flora extends CityNode implements FloraInputs {
	private inputs: FloraInputs;
	private readonly planner = new FloraPlanner();

	/**
	 * Creates a detached greening layer.
	 *
	 * @param options - Optional name and inputs. Omitted fields use defaults.
	 * @throws RangeError when an option is unknown, not finite or out of range.
	 */
	constructor(options: FloraOptions = {}) {
		const { name: _name, ...authored } = validatePatch(options, floraSchema, KIND);
		super({ name: options.name }, KIND);
		this.inputs = Object.freeze({ ...defaults, ...authored });
	}

	get rainfall(): number {
		return this.inputs.rainfall;
	}
	get irrigation(): number {
		return this.inputs.irrigation;
	}
	get windDir(): number {
		return this.inputs.windDir;
	}
	get pioneers(): number {
		return this.inputs.pioneers;
	}
	get blossoms(): number {
		return this.inputs.blossoms;
	}
	get hanging(): number {
		return this.inputs.hanging;
	}
	get climbing(): number {
		return this.inputs.climbing;
	}
	get decks(): number {
		return this.inputs.decks;
	}
	get trees(): number {
		return this.inputs.trees;
	}
	get ecoHardware(): boolean {
		return this.inputs.ecoHardware;
	}
	get dayOfYear(): number {
		return this.inputs.dayOfYear;
	}
	get years(): number {
		return this.inputs.years;
	}

	/** Growth of every layer at the current succession year. */
	get growth(): LayerGrowth {
		return layerGrowth(this.years);
	}

	/**
	 * Frozen plan for all sibling Envelopes, derived on read. It stays the same object until a
	 * structural input, the seed or the geometry of a sibling changes. Detached nodes plan nothing.
	 */
	get plan(): FloraPlan {
		const siblings = this.parent?.children ?? [];
		const envelopes = siblings.filter((node) => node instanceof Envelope);
		return this.planner.read(envelopes, this.inputs, this.seed);
	}

	/** Applies a validated patch and emits one change. An invalid patch changes nothing. */
	override setValues(patch: FloraOptions): this {
		return super.setValues(validatePatch(patch, floraSchema, KIND));
	}

	/** Serializes the name and all non-default inputs. */
	override toJSON(): FloraJSON {
		return { ...super.toJSON(), kind: KIND, ...authoredInputs(this.inputs) };
	}

	/** Restores a validated Flora node. */
	static override fromJSON(json: unknown): Flora {
		return CityNode.restore(json, KIND) as Flora;
	}

	protected override valueSchema(): ValueSchema {
		return floraSchema;
	}

	protected override applyValue(key: string, value: unknown): void {
		if (key === 'name') super.applyValue(key, value);
		else this.inputs = Object.freeze({ ...this.inputs, [key]: value });
	}
}

const KIND = 'flora';

defineKind(
	KIND,
	(name, { kind: _kind, variation: _variation, children: _children, ...fields }) =>
		new Flora({ ...fields, name })
);
