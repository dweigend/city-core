/** Fixed-size uniform table of surface finishes shared by palettes and facade shadings (A8). */

import { uniformArray } from 'three/tsl';
import { Color, Vector2, Vector4 } from 'three/webgpu';
import type { Finish, Palette } from '../sim/envelope/grammar-rules.ts';
import * as pattern from './envelope-pattern.ts';

/** Default color, roughness, and metalness for unstyled or reset slots. */
export const DEFAULT_COLOR = 0xc7c2b8;
export const DEFAULT_ROUGHNESS = 0.86;
export const DEFAULT_METALNESS = 0;

/** Canonical `surfaces` keys of the scope labels. The labels themselves stay valid as a fallback. */
const LABEL_KEYS: ReadonlyMap<string, string> = new Map([
	['Wall', 'wall'],
	['Roof', 'roof']
]);

/** Key of `surfaces` that styles scopes with `label`, lowercase first, or `undefined`. */
export function labelKey(surfaces: Palette, label: string): string | undefined {
	const key = LABEL_KEYS.get(label);
	if (key !== undefined && Object.hasOwn(surfaces, key)) return key;
	return Object.hasOwn(surfaces, label) ? label : undefined;
}

/** One finish per slot. Writing a slot changes uniforms only. */
export class FinishTable {
	private readonly colorValues: Color[];
	private readonly opticValues: Vector2[];
	private readonly patternValues: Vector4[];
	/** Linear RGB per slot. */
	readonly colors: ReturnType<typeof uniformArray<'color'>>;
	/** `(roughness, metalness)` per slot. */
	readonly surfaces: ReturnType<typeof uniformArray<'vec2'>>;
	/** `(patternId, scaleMeters, strength, opacity)` per slot. */
	readonly patterns: ReturnType<typeof uniformArray<'vec4'>>;

	/** Reserves `slotCount` slots with the default finish. */
	constructor(slotCount: number) {
		const slots = Array.from({ length: slotCount });
		this.colorValues = slots.map(() => new Color(DEFAULT_COLOR));
		this.opticValues = slots.map(() => new Vector2(DEFAULT_ROUGHNESS, DEFAULT_METALNESS));
		this.patternValues = slots.map(() => new Vector4(0, 1, 0, 1));
		this.colors = uniformArray(this.colorValues, 'color');
		this.surfaces = uniformArray(this.opticValues, 'vec2');
		this.patterns = uniformArray(this.patternValues, 'vec4');
	}

	/** Writes a validated finish; omitted fields take the defaults. */
	write(slot: number, finish: Finish): void {
		this.colorValues[slot].setHex(finish.color);
		this.opticValues[slot].set(
			finish.roughness ?? DEFAULT_ROUGHNESS,
			finish.metalness ?? DEFAULT_METALNESS
		);
		const kind = finish.pattern ?? 'none';
		this.patternValues[slot].set(
			pattern.PATTERN_IDS[kind],
			finish.patternScale ?? pattern.DEFAULT_PATTERN_SCALE[kind],
			finish.patternStrength ?? pattern.DEFAULT_PATTERN_STRENGTH,
			finish.opacity ?? 1
		);
	}
}
