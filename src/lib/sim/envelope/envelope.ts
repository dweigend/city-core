/**
 * Headless `Envelope` scene node owning declarative facade grammar inputs (A3),
 * eagerly deriving immutable scopes and depth cuts atomically on construction and `setValues`.
 */

import { CityNode, defineKind } from '../city-node.ts';
import { hashSeed } from '../seeded-random.ts';
import { validateString } from '../value-validation.ts';
import {
	type EnvelopeJSON,
	type EnvelopeOptions,
	type EnvelopeState,
	initEnvelopeState,
	patchEnvelopeState,
	serializeEnvelopeState
} from './envelope-options.ts';
import { type EnvelopeAttributes, type Scope, volumeToScopes } from './envelope-scope.ts';
import type { EnvelopeVolume } from './envelope-volume.ts';
import { type DerivationResult, deriveEnvelope } from './grammar-derive.ts';
import type { RuleMap } from './grammar-rules.ts';

export type { EnvelopeJSON, EnvelopeOptions } from './envelope-options.ts';

/** Headless architectural envelope grammar node attached to a `CityScene` or used standalone. */
export class Envelope extends CityNode {
	private state: EnvelopeState;
	private cachedRoots: readonly Scope[];
	private cachedDerivation: { readonly seed: number; readonly result: DerivationResult };

	/** Creates a validated detached `Envelope` node and eagerly verifies grammar derivation. */
	constructor(options: EnvelopeOptions = {}) {
		const state = initEnvelopeState(options);
		super({ name: options.name }, kind);
		const roots = volumeToScopes(state.volume, state.floorHeight, state.datum, state.roofs);
		const seed = this.seed;
		const result = deriveEnvelope({
			roots,
			rules: state.rules,
			params: state.params,
			seed,
			datum: state.datum
		});
		this.state = state;
		this.cachedRoots = roots;
		this.cachedDerivation = { seed, result };
	}

	get volume(): EnvelopeVolume {
		return this.state.volume;
	}

	get floorHeight(): number {
		return this.state.floorHeight;
	}

	get datum(): number {
		return this.state.datum;
	}

	get params(): EnvelopeAttributes {
		return this.state.params;
	}

	get rules(): RuleMap {
		return this.state.rules;
	}

	/** Authored facade grammar name, or `undefined` when no facade grammar is selected. */
	get facade(): string | undefined {
		return this.state.facade;
	}

	/** Whether closed quad caps are exposed as Roof root scopes. */
	get roofs(): boolean {
		return this.state.roofs;
	}

	/** Initial outward-facing Wall and optional Roof scopes (depth 0). */
	get roots(): readonly Scope[] {
		return this.cachedRoots;
	}

	/** Final derived leaf scopes for the current inputs and scene seed. */
	get scopes(): readonly Scope[] {
		return this.ensureDerivation().leaves;
	}

	/** Complete non-overlapping scope cuts at each depth `0..maxDepth`. */
	get levels(): readonly (readonly Scope[])[] {
		return this.ensureDerivation().levels;
	}

	/** Deepest derivation level reached by the active grammar. */
	get maxDepth(): number {
		return Math.max(0, this.levels.length - 1);
	}

	/** Validates and derives candidate state atomically before committing or emitting `'change'`. */
	override setValues(patch: EnvelopeOptions): this {
		const nextState = patchEnvelopeState(this.state, patch);
		const name = patch.name === undefined ? this.name : validateString('name', patch.name);
		if (name && name !== this.name && this.parent?.children.some((node) => node.name === name)) {
			throw new RangeError('name must be unique among siblings');
		}
		const rootsChanged =
			nextState.volume !== this.state.volume ||
			nextState.floorHeight !== this.state.floorHeight ||
			nextState.datum !== this.state.datum ||
			nextState.roofs !== this.state.roofs;
		const nextRoots = rootsChanged
			? volumeToScopes(nextState.volume, nextState.floorHeight, nextState.datum, nextState.roofs)
			: this.cachedRoots;
		const nextSeed = this.seedForName(name);
		const nextResult = deriveEnvelope({
			roots: nextRoots,
			rules: nextState.rules,
			params: nextState.params,
			seed: nextSeed,
			datum: nextState.datum
		});
		this.state = nextState;
		if (name !== this.name) super.applyValue('name', name);
		this.cachedRoots = nextRoots;
		this.cachedDerivation = { seed: nextSeed, result: nextResult };
		this.emitChange();
		return this;
	}

	/** Serializes authored non-default inputs and subtree metadata only (A3). */
	override toJSON(): EnvelopeJSON {
		return {
			...super.toJSON(),
			kind,
			...serializeEnvelopeState(this.state)
		};
	}

	/** Restores a validated `Envelope` node from JSON. */
	static override fromJSON(json: unknown): Envelope {
		return CityNode.restore(json, kind) as Envelope;
	}

	private seedForName(name: string): number {
		if (name === this.name || !this.parent) return this.seed;
		const key =
			name || this.parent.children.filter((child) => child.kind === this.kind).indexOf(this);
		const base = hashSeed(this.parent.seed, this.kind, key);
		return this.rerollCount === 0 ? base : hashSeed(base, 'reroll', this.rerollCount);
	}

	private ensureDerivation(): DerivationResult {
		const seed = this.seed;
		if (this.cachedDerivation.seed !== seed) {
			this.cachedDerivation = {
				seed,
				result: deriveEnvelope({
					roots: this.cachedRoots,
					rules: this.state.rules,
					params: this.state.params,
					seed,
					datum: this.state.datum
				})
			};
		}
		return this.cachedDerivation.result;
	}
}

const kind = 'Envelope';
defineKind(kind, (name, { kind: _kind, variation: _variation, children: _children, ...fields }) => {
	return new Envelope({ ...fields, name });
});
