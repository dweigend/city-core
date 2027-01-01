/**
 * Owns the plants of a scene, either on all sibling buildings or on an authored patch of ground.
 * It reads Envelopes and Terrain, needs neither of them and never changes them (A1).
 */

import { CityNode, type CityNodeJSON, defineKind } from '../city-node.ts';
import { Envelope } from '../envelope/envelope.ts';
import { findSceneTerrain } from '../terrain/terrain.ts';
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
import { hasGround } from './surfaces/ground-surface.ts';

/**
 * Greening layer. Without ground it greens the Envelopes next to it in a `CityScene`. With
 * `groundWidth` and `groundDepth` it grows a meadow with trees there and leaves buildings bare.
 */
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
		super({ name: options.name }, SEED_KIND);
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
	get groundX(): number {
		return this.inputs.groundX;
	}
	get groundZ(): number {
		return this.inputs.groundZ;
	}
	get groundWidth(): number {
		return this.inputs.groundWidth;
	}
	get groundDepth(): number {
		return this.inputs.groundDepth;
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
	 * Frozen plan, derived on read. It stays the same object until a structural input, the seed, the
	 * geometry of a sibling or the Terrain below the ground changes. A detached node plans its own
	 * ground at Y = 0, or nothing.
	 */
	get plan(): FloraPlan {
		const siblings = this.parent?.children ?? [];
		const envelopes = siblings.filter((node) => node instanceof Envelope);
		const terrain = hasGround(this.inputs) ? findSceneTerrain(this)?.currentSurface() : undefined;
		return this.planner.read({ envelopes, terrain }, this.inputs, this.seed);
	}

	/** Applies a validated patch and emits one change. An invalid patch changes nothing. */
	override setValues(patch: FloraOptions): this {
		return super.setValues(validatePatch(patch, floraSchema, KIND));
	}

	/** Serializes the name and all non-default inputs under the kind 'Flora'. */
	override toJSON(): Omit<FloraJSON, 'kind'> & CityNodeJSON & { readonly kind: 'Flora' } {
		return { ...super.toJSON(), kind: KIND, ...authoredInputs(this.inputs) };
	}

	/** Restores a validated Flora node. Also accepts the former kind 'flora'. */
	static override fromJSON(json: unknown): Flora {
		const node = CityNode.restore(json);
		if (node instanceof Flora) return node;
		throw new RangeError('kind must resolve to Flora');
	}

	protected override valueSchema(): ValueSchema {
		return floraSchema;
	}

	protected override applyValue(key: string, value: unknown): void {
		if (key === 'name') super.applyValue(key, value);
		else this.inputs = Object.freeze({ ...this.inputs, [key]: value });
	}
}

const KIND = 'Flora';
/** Former JSON kind. It stays the runtime kind, because seeds hash it and saved plants must not change. */
const SEED_KIND = 'flora';

for (const kind of [KIND, SEED_KIND]) {
	defineKind(
		kind,
		(name, { kind: _kind, variation: _variation, children: _children, ...fields }) =>
			new Flora({ ...fields, name })
	);
}
