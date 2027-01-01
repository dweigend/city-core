/** Live slot table that maps material tokens to shader uniforms (A8). */

import { uniformArray } from 'three/tsl';
import { Color, type MeshStandardNodeMaterial, Vector2, Vector4 } from 'three/webgpu';
import type { Scope } from '../sim/envelope/envelope-scope.ts';
import type { Finish, Palette } from '../sim/envelope/grammar-rules.ts';
import { MAX_FINISHES } from '../sim/envelope/surface-finish.ts';
import * as material from './envelope-material.ts';
import * as pattern from './envelope-pattern.ts';

const NO_FINISHES: Palette = Object.freeze({});

/**
 * Finishes of one renderer or one Envelope. Editing a finish writes uniforms. Only a changed set of
 * tokens or a change between opaque and translucent advances `revision`, which outdates geometry.
 */
export class EnvelopePalette {
	private finishes: Palette = NO_FINISHES;
	private surfaces: Palette = NO_FINISHES;
	private version = 0;
	private readonly tokenToSlot = new Map<string, number>();
	private readonly freeSlots: number[];
	private readonly colors: Color[];
	private readonly optics: Vector2[];
	private readonly patterns: Vector4[];
	private readonly tables: material.PaletteTables;

	/** Reserves `capacity` tokens plus slot 0, the label-hash color of unstyled parts. */
	constructor(capacity = MAX_FINISHES) {
		const slots = Array.from({ length: capacity + 1 }, (_, slot) => slot);
		this.freeSlots = slots.slice(1).reverse();
		this.colors = slots.map(() => new Color(material.DEFAULT_COLOR));
		this.optics = slots.map(
			() => new Vector2(material.DEFAULT_ROUGHNESS, material.DEFAULT_METALNESS)
		);
		this.patterns = slots.map(() => new Vector4(0, 1, 0, 1));
		this.tables = {
			colors: uniformArray(this.colors, 'color'),
			surfaces: uniformArray(this.optics, 'vec2'),
			patterns: uniformArray(this.patterns, 'vec4')
		};
	}

	/** Advances when geometry that stores slots or separates glass must be rebuilt. */
	get revision(): number {
		return this.version;
	}

	/** Returns the GPU uniform slot of a token (`0` when absent). */
	slotFor(token: string | undefined): number {
		return this.tokenToSlot.get(token ?? '') ?? 0;
	}

	/** Returns true when `token` has `opacity < 1` and draws in the glass pass. */
	isTranslucent(token: string | undefined): boolean {
		return token !== undefined && isTranslucentFinish(this.finishes[token]);
	}

	/** Authored material token, or the scope label when `surfaces` styles that label. */
	tokenOf({ part, label }: Scope): string | undefined {
		return part?.material ?? (Object.hasOwn(this.surfaces, label) ? label : undefined);
	}

	/** Builds a material that reads this table. The caller disposes it. */
	createMaterial(inputs: material.MaterialInputs = {}): MeshStandardNodeMaterial {
		return material.createEnvelopeMaterial(this.tables, inputs);
	}

	/** Replaces all finishes with validated maps; `surfaces` wins over `base`. */
	replace(base: Palette, surfaces: Palette = NO_FINISHES): void {
		const next = { ...base, ...surfaces };
		let changed = this.release(next);
		for (const [token, finish] of Object.entries(next)) {
			const existing = this.tokenToSlot.get(token);
			const slot = existing ?? this.freeSlots.pop();
			if (slot === undefined) throw new RangeError('Material slot pool exhausted');
			changed ||= !existing || this.isTranslucent(token) !== isTranslucentFinish(finish);
			changed ||= Object.hasOwn(this.surfaces, token) !== Object.hasOwn(surfaces, token);
			this.tokenToSlot.set(token, slot);
			this.write(slot, finish);
		}
		this.finishes = next;
		this.surfaces = surfaces;
		if (changed) this.version++;
	}

	/** Frees the slots of tokens missing from `next`. */
	private release(next: Palette): boolean {
		let released = false;
		for (const [token, slot] of this.tokenToSlot) {
			if (Object.hasOwn(next, token)) continue;
			this.write(slot, { color: material.DEFAULT_COLOR });
			this.tokenToSlot.delete(token);
			this.freeSlots.push(slot);
			released = true;
		}
		return released;
	}

	private write(slot: number, finish: Finish): void {
		this.colors[slot].setHex(finish.color);
		this.optics[slot].set(
			finish.roughness ?? material.DEFAULT_ROUGHNESS,
			finish.metalness ?? material.DEFAULT_METALNESS
		);
		const kind = finish.pattern ?? 'none';
		this.patterns[slot].set(
			pattern.PATTERN_IDS[kind],
			finish.patternScale ?? pattern.DEFAULT_PATTERN_SCALE[kind],
			finish.patternStrength ?? pattern.DEFAULT_PATTERN_STRENGTH,
			finish.opacity ?? 1
		);
	}
}

function isTranslucentFinish(finish: Finish | undefined): boolean {
	return (finish?.opacity ?? 1) < 0.999;
}
