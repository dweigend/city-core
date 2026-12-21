/**
 * Headless `EnvelopeSet`: prototype `Envelope` children instanced at authored placements (A3),
 * with an optional params overlay and derived world matrices and bounding spheres.
 */

import { CityNode, type CityNodeJSON, type CityNodeOptions, defineKind } from '../city-node.ts';
import { validateString } from '../value-validation.ts';
import { Envelope } from './envelope.ts';
import { validateParams } from './envelope-options.ts';
import {
	type EnvelopePlacement,
	reliefBounds,
	validatePlacements,
	writePlacementMatrix,
	writePlacementSphere
} from './envelope-placement.ts';
import type { EnvelopeAttributes } from './envelope-scope.ts';

export type { EnvelopePlacement } from './envelope-placement.ts';

/** Inputs accepted by `new EnvelopeSet(...)` and `envelopeSet.setValues(...)`. */
export interface EnvelopeSetOptions extends CityNodeOptions {
	/** Instances of the prototype children, keyed by prototype `name` (default `[]`). */
	readonly placements?: readonly EnvelopePlacement[];
	/** Params merged over every prototype's own `params` when building (default `{}`). */
	readonly params?: EnvelopeAttributes;
}

/** Inputs-only JSON snapshot produced by `envelopeSet.toJSON()` (A3). */
export interface EnvelopeSetJSON extends CityNodeJSON {
	readonly kind: 'EnvelopeSet';
	readonly placements?: readonly EnvelopePlacement[];
	readonly params?: EnvelopeAttributes;
}

/** Derived per-placement world data, independent of the facade parameter overlay. */
interface PlacementSnapshot {
	readonly transforms: Float32Array;
	readonly spheres: Float32Array;
	readonly prototypes: readonly PrototypeSnapshot[];
}

/** Snapshot keys for bounds and the renderer's placement-to-draw bindings. */
interface PrototypeSnapshot {
	readonly child: Envelope;
	readonly name: string;
	readonly volume: Envelope['volume'];
	readonly facade: Envelope['facade'];
}

const OPTION_KEYS = new Set(['name', 'placements', 'params']);
const EMPTY_PARAMS: EnvelopeAttributes = Object.freeze({});
const NO_PLACEMENTS: readonly EnvelopePlacement[] = Object.freeze([]);

/**
 * Many placed copies of a few prototype Envelopes. Prototypes are its `Envelope` children,
 * authored around the origin; placements reference them by `name`. Renderers build each
 * prototype once and instance it, so `setValues({ params })` rebuilds prototypes, not houses.
 */
export class EnvelopeSet extends CityNode {
	private placementList: readonly EnvelopePlacement[];
	private overlay: EnvelopeAttributes;
	private snapshot: PlacementSnapshot | null = null;

	/** Creates a detached set with validated placements and params overlay. */
	constructor(options: EnvelopeSetOptions = {}) {
		assertOptions(options);
		super({ name: options.name }, kind);
		this.placementList =
			options.placements === undefined ? NO_PLACEMENTS : validatePlacements(options.placements);
		this.overlay = options.params === undefined ? EMPTY_PARAMS : validateParams(options.params);
	}

	get placements(): readonly EnvelopePlacement[] {
		return this.placementList;
	}

	get params(): EnvelopeAttributes {
		return this.overlay;
	}

	/** Direct `Envelope` children in order. */
	get prototypes(): readonly Envelope[] {
		return this.children.filter((child): child is Envelope => child instanceof Envelope);
	}

	/** Column-major world matrices `T · Ry · S`, 16 floats per placement. Do not mutate. */
	get transforms(): Float32Array {
		return this.ensureSnapshot().transforms;
	}

	/**
	 * World bounding spheres `(cx, cy, cz, radius)` in meters, 4 floats per placement, around the
	 * prototype's `reliefBounds` (relief margin and roof headroom), scaled with the placement.
	 * Radius `0` marks a missing prototype.
	 */
	get spheres(): Float32Array {
		return this.ensureSnapshot().spheres;
	}

	/** Prototype child by `name`, or `null` when none matches. */
	prototype(name: string): Envelope | null {
		return this.prototypes.find((child) => child.name === name) ?? null;
	}

	/** Prototype `params` with this set's `params` overlay merged on top. */
	resolvedParams(prototype: Envelope): EnvelopeAttributes {
		if (!Object.keys(this.overlay).length) return prototype.params;
		return Object.freeze({ ...prototype.params, ...this.overlay });
	}

	/** Validates the whole patch before applying it, then emits one `'change'`. */
	override setValues(patch: EnvelopeSetOptions): this {
		assertOptions(patch);
		const placements =
			patch.placements === undefined ? this.placementList : validatePlacements(patch.placements);
		const params = patch.params === undefined ? this.overlay : validateParams(patch.params);
		const name = patch.name === undefined ? this.name : validateString('name', patch.name);
		if (name && name !== this.name && this.parent?.children.some((node) => node.name === name)) {
			throw new RangeError('name must be unique among siblings');
		}
		if (name !== this.name) this.applyValue('name', name);
		if (placements !== this.placementList) this.snapshot = null;
		this.placementList = placements;
		this.overlay = params;
		// An overlay edit changes the facade, but neither placement matrices nor volume bounds.
		super.emitChange();
		return this;
	}

	/** Serializes authored non-default inputs and prototype children only (A3). */
	override toJSON(): EnvelopeSetJSON {
		return {
			...super.toJSON(),
			kind,
			...(this.placementList.length > 0 && { placements: this.placementList }),
			...(Object.keys(this.overlay).length > 0 && { params: this.overlay })
		};
	}

	/** Restores a validated `EnvelopeSet` with its prototype children from JSON. */
	static override fromJSON(json: unknown): EnvelopeSet {
		return CityNode.restore(json, kind) as EnvelopeSet;
	}

	/** Retains placement data across prototype edits that leave bounds and draw bindings intact. */
	protected override emitChange(source: CityNode = this): void {
		if (this.snapshot && !this.matchesPrototypes(this.snapshot.prototypes)) this.snapshot = null;
		super.emitChange(source);
	}

	private matchesPrototypes(previous: readonly PrototypeSnapshot[]): boolean {
		const current = this.prototypes;
		return (
			current.length === previous.length &&
			previous.every(
				({ child, name, volume, facade }, i) =>
					current[i] === child &&
					child.name === name &&
					child.volume === volume &&
					child.facade === facade
			)
		);
	}

	private ensureSnapshot(): PlacementSnapshot {
		if (this.snapshot) return this.snapshot;
		const count = this.placementList.length;
		const transforms = new Float32Array(count * 16);
		const spheres = new Float32Array(count * 4);
		const prototypes = this.prototypes.map((child) => {
			const { name, volume, facade } = child;
			return { child, name, volume, facade };
		});
		const bounds = new Map(prototypes.map(({ name, volume }) => [name, reliefBounds(volume)]));
		for (const [i, placement] of this.placementList.entries()) {
			writePlacementMatrix(placement, transforms, i * 16);
			const local = bounds.get(placement.prototype) ?? null;
			writePlacementSphere(transforms, i * 16, local, spheres, i * 4);
		}
		this.snapshot = { transforms, spheres, prototypes };
		return this.snapshot;
	}
}

function assertOptions(options: unknown): void {
	if (!options || typeof options !== 'object' || Array.isArray(options)) {
		throw new RangeError('EnvelopeSet options must be a plain object');
	}
	for (const key of Object.keys(options)) {
		if (!OPTION_KEYS.has(key)) throw new RangeError(`Unknown EnvelopeSet option '${key}'`);
	}
}

const kind = 'EnvelopeSet';
defineKind(kind, (name, { kind: _kind, variation: _variation, children: _children, ...fields }) => {
	return new EnvelopeSet({ ...fields, name });
});
