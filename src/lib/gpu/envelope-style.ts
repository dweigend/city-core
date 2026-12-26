/** Live Envelope uniforms (A8). Depth and palette slot or transparency changes rebuild draws. */

import { uniformArray } from 'three/tsl';
import { Color, type MeshStandardNodeMaterial, Vector2, Vector4 } from 'three/webgpu';
import type { Finish, Palette, SurfacePattern } from '../sim/envelope/grammar-rules.ts';
import { EnvelopeLodSettings } from './envelope-lod.ts';
import * as material from './envelope-material.ts';
import * as pattern from './envelope-pattern.ts';
import {
	defaults,
	ENVELOPE_VIEWS,
	type EnvelopeStyle,
	type EnvelopeView
} from './envelope-style-options.ts';
import { ANALYTIC_FIELDS, type AnalyticField } from './facades/analytic-fields.ts';
import {
	assignOverrides,
	createOverrides,
	type EnvelopeOverrides
} from './facades/facade-overrides.ts';

export type { EnvelopeLodStyle } from './envelope-lod.ts';
export type { MaterialInputs } from './envelope-material.ts';
export type { EnvelopeStyle } from './envelope-style-options.ts';
export type { EnvelopeOverrides } from './facades/facade-overrides.ts';

/** Fixed slot capacity for logical material tokens (slot 0 = unstyled label-hash fallback). */
export const MAX_MATERIAL_SLOTS = 32;
const MAX_TOKENS = MAX_MATERIAL_SLOTS - 1;

/** Renderer-local Envelope uniforms, palette table, and draw switches (A8). */
export class EnvelopeUniforms implements EnvelopeStyle {
	private currentPalette: Palette = Object.freeze({});
	/** Live camera LOD thresholds of instanced `EnvelopeSet` draws. */
	readonly lod = new EnvelopeLodSettings();
	/** Set by the overlay each frame; see `EnvelopeStyle.analyticFallback`. */
	analyticFallback: string | null = null;
	private readonly live: Omit<EnvelopeStyle, 'palette' | 'overrides' | 'lod' | 'analyticFallback'> =
		{
			...defaults
		};
	private readonly liveOverrides = createOverrides();
	private geoRevision = 0;

	private readonly tokenToSlot = new Map<string, number>();
	private readonly freeSlots = Array.from({ length: MAX_TOKENS }, (_, i) => MAX_TOKENS - i);
	private readonly colors = slots(() => new Color(material.DEFAULT_COLOR));
	private readonly surfaces = slots(
		() => new Vector2(material.DEFAULT_ROUGHNESS, material.DEFAULT_METALNESS)
	);
	private readonly patterns = slots(() => new Vector4(0, 1, 0, 1));
	private readonly tables: material.PaletteTables = {
		colors: uniformArray(this.colors, 'color'),
		surfaces: uniformArray(this.surfaces, 'vec2'),
		patterns: uniformArray(this.patterns, 'vec4')
	};

	/** Initializes the fixed-size palette from validated finishes. */
	constructor(initialPalette: Palette = {}) {
		this.replacePalette(initialPalette);
	}
	/** Live table: assigning a key changes shader uniforms only, never `geometryVersion`. */
	get overrides(): EnvelopeOverrides {
		return this.liveOverrides;
	}
	set overrides(patch: Partial<EnvelopeOverrides>) {
		assignOverrides(this.liveOverrides, patch);
	}

	/** Revision for depth, palette membership and transparency changes. */
	get geometryVersion(): number {
		return this.geoRevision;
	}
	get visible(): boolean {
		return this.live.visible;
	}
	set visible(value: boolean) {
		this.live.visible = checkedBool('visible', value);
	}
	get mass(): boolean {
		return this.live.mass;
	}
	set mass(value: boolean) {
		this.live.mass = checkedBool('mass', value);
	}
	get parts(): boolean {
		return this.live.parts;
	}
	set parts(value: boolean) {
		this.live.parts = checkedBool('parts', value);
	}
	get wireframe(): boolean {
		return this.live.wireframe;
	}
	set wireframe(value: boolean) {
		this.live.wireframe = checkedBool('wireframe', value);
	}
	get axes(): boolean {
		return this.live.axes;
	}
	set axes(value: boolean) {
		this.live.axes = checkedBool('axes', value);
	}
	get view(): EnvelopeView {
		return this.live.view;
	}
	set view(value: EnvelopeView) {
		this.live.view = checkedChoice('view', value, ENVELOPE_VIEWS);
	}
	get analyticField(): AnalyticField {
		return this.live.analyticField;
	}
	set analyticField(value: AnalyticField) {
		const names = Object.keys(ANALYTIC_FIELDS) as AnalyticField[];
		this.live.analyticField = checkedChoice('analyticField', value, names);
	}
	get depth(): 'leaves' | number {
		return this.live.depth;
	}
	set depth(value: 'leaves' | number) {
		if (value !== 'leaves' && (!Number.isInteger(value) || value < 0)) {
			throw new RangeError("depth must be 'leaves' or a non-negative integer");
		}
		if (value === this.live.depth) return;
		this.live.depth = value;
		this.geoRevision++;
	}
	get palette(): Palette {
		return this.currentPalette;
	}
	set palette(next: Palette) {
		this.replacePalette(next);
	}

	/** Returns true when `token` is configured with `opacity < 1` (glass/membrane pass). */
	isTranslucent(token: string | undefined): boolean {
		return token !== undefined && isTranslucentFinish(this.currentPalette[token]);
	}

	/** Returns the GPU uniform slot for a styled material token (`0` when unstyled or absent). */
	slotFor(token: string | undefined): number {
		return this.tokenToSlot.get(token ?? '') ?? 0;
	}

	/** Builds a TSL material reading live palette slots and optional metric surface patterns. */
	createMaterial(inputs: material.MaterialInputs = {}): MeshStandardNodeMaterial {
		return material.createEnvelopeMaterial(this.tables, inputs);
	}

	private replacePalette(next: unknown): void {
		const clean = material.parsePalette(next, MAX_TOKENS);
		let changed = false;
		for (const [token, slot] of this.tokenToSlot) {
			if (Object.hasOwn(clean, token)) continue;
			this.applyFinish(slot, { color: material.DEFAULT_COLOR });
			this.tokenToSlot.delete(token);
			this.freeSlots.push(slot);
			changed = true;
		}
		for (const [token, finish] of Object.entries(clean)) {
			const existing = this.tokenToSlot.get(token);
			const slot = existing ?? this.freeSlots.pop();
			if (slot === undefined) throw new RangeError('Material slot pool exhausted');
			if (!existing || this.isTranslucent(token) !== isTranslucentFinish(finish)) changed = true;
			this.tokenToSlot.set(token, slot);
			this.applyFinish(slot, finish);
		}
		this.currentPalette = Object.freeze(clean);
		if (changed) this.geoRevision++;
	}

	private applyFinish(slot: number, finish: Finish): void {
		this.colors[slot].setHex(finish.color);
		this.surfaces[slot].set(
			finish.roughness ?? material.DEFAULT_ROUGHNESS,
			finish.metalness ?? material.DEFAULT_METALNESS
		);
		const kind: SurfacePattern = finish.pattern ?? 'none';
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

function checkedBool(key: string, value: boolean): boolean {
	if (typeof value !== 'boolean') throw new RangeError(`${key} must be a boolean`);
	return value;
}

function checkedChoice<T extends string>(key: string, value: T, options: readonly T[]): T {
	if (!options.includes(value))
		throw new RangeError(`${key} must be one of: ${options.join(', ')}`);
	return value;
}

function slots<T>(create: () => T): T[] {
	return Array.from({ length: MAX_MATERIAL_SLOTS }, create);
}
