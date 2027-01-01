/**
 * Headless `Envelope` scene node owning declarative facade grammar inputs (A3),
 * eagerly deriving immutable scopes and depth cuts atomically on construction and `setValues`.
 */

import { CityNode, defineKind } from '../city-node.ts';
import type { Vec3 } from '../ports.ts';
import { findSceneTerrain } from '../terrain/terrain.ts';
import { clampedSample } from '../terrain/waterline.ts';
import { validateParams } from './envelope-design.ts';
import {
	type EnvelopeJSON,
	type EnvelopeOptions,
	type EnvelopeState,
	initEnvelopeState,
	patchEnvelopeState,
	serializeEnvelopeState
} from './envelope-options.ts';
import type { EnvelopeGround } from './envelope-pose.ts';
import { type EnvelopeAttributes, type Scope, volumeToScopes } from './envelope-scope.ts';
import type { SeamRole } from './envelope-seams.ts';
import type { EnvelopeVolume } from './envelope-volume.ts';
import { type DerivationResult, deriveEnvelope } from './grammar-derive.ts';
import type { Palette, RuleMap } from './grammar-rules.ts';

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

	/** Authored translation in meters. Volume, roots and scopes stay around the local origin (A9). */
	get position(): Vec3 {
		return this.state.position;
	}

	/** Authored rotation about +Y in radians. */
	get rotationY(): number {
		return this.state.rotationY;
	}

	get ground(): EnvelopeGround {
		return this.state.ground;
	}

	/**
	 * World translation of the local origin: `position`, raised by the closest Terrain when `ground`
	 * is `'terrain'`. Outside of it the height of its border counts, without one Y = 0.
	 */
	get worldPosition(): Vec3 {
		const { position, ground } = this.state;
		if (ground === 'none') return position;
		const surface = findSceneTerrain(this)?.currentSurface();
		const [x, y, z] = position;
		return [x, y + (surface ? clampedSample(surface, x, z).height : 0), z];
	}

	/** Role of the top. Facade grammars end flush at `volume.topY` below a `'joint'`. */
	get capRole(): SeamRole {
		return this.state.capRole;
	}

	/** Role of the foot. Facade grammars build nothing below `volume.bottomY` at a `'joint'`. */
	get baseRole(): SeamRole {
		return this.state.baseRole;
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

	/** Authored finishes of this Envelope, empty when none are set. Renderers read them live. */
	get surfaces(): Palette {
		return this.state.surfaces;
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

	/**
	 * Validates and derives candidate state atomically before committing it. Emits one `'change'`,
	 * or none when every value equals the current one.
	 *
	 * @throws RangeError for invalid inputs, such as params that the facade grammar rejects.
	 */
	override setValues(patch: EnvelopeOptions): this {
		const nextState = patchEnvelopeState(this.state, patch);
		const name = this.checkedName(patch.name);
		if (nextState === this.state && name === this.name) return this;
		// New seam roles replace the roots as well, because their identity marks stale facade meshes.
		const rootsChanged =
			nextState.capRole !== this.state.capRole ||
			nextState.baseRole !== this.state.baseRole ||
			nextState.volume !== this.state.volume ||
			nextState.floorHeight !== this.state.floorHeight ||
			nextState.datum !== this.state.datum ||
			nextState.roofs !== this.state.roofs;
		const nextRoots = rootsChanged
			? volumeToScopes(nextState.volume, nextState.floorHeight, nextState.datum, nextState.roofs)
			: this.cachedRoots;
		const nextSeed = this.plannedSeed(name);
		// Scopes keep their identity when only `surfaces` or `facade` change, so renderers can skip them.
		const rederive =
			rootsChanged ||
			nextState.rules !== this.state.rules ||
			nextState.params !== this.state.params ||
			nextSeed !== this.cachedDerivation.seed;
		const nextResult = rederive
			? deriveEnvelope({
					roots: nextRoots,
					rules: nextState.rules,
					params: nextState.params,
					seed: nextSeed,
					datum: nextState.datum
				})
			: this.cachedDerivation.result;
		this.state = nextState;
		if (name !== this.name) super.applyValue('name', name);
		this.cachedRoots = nextRoots;
		this.cachedDerivation = { seed: nextSeed, result: nextResult };
		this.emitChange();
		return this;
	}

	/**
	 * Merges `patch` over the current `params`, with the checks and events of `setValues()`. Edit
	 * Spectrum through its `resolve()` instead, which also derives the row offset.
	 *
	 * @throws RangeError for an invalid patch, which changes nothing.
	 */
	setParams(patch: EnvelopeAttributes): void {
		this.setValues({ params: { ...this.params, ...validateParams(patch) } });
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
