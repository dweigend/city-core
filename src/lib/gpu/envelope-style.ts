/**
 * Live A8 GPU appearance controls and TSL `uniformArray` palette for the Envelope overlay.
 * Palette color/roughness/pattern edits and visibility toggles update live without rebuilding
 * GPU geometry; only `depth` edits or opaque/translucent flips bump `geometryVersion`.
 */

import { uniformArray } from 'three/tsl';
import { Color, type MeshStandardNodeMaterial, Vector2, Vector4 } from 'three/webgpu';
import type { Finish, Palette, SurfacePattern } from '../sim/envelope/grammar-rules.ts';
import {
	createEnvelopeMaterial,
	DEFAULT_COLOR,
	DEFAULT_METALNESS,
	DEFAULT_ROUGHNESS,
	type MaterialInputs,
	parsePalette
} from './envelope-material.ts';
import {
	DEFAULT_PATTERN_SCALE,
	DEFAULT_PATTERN_STRENGTH,
	PATTERN_IDS
} from './envelope-pattern.ts';

export type { MaterialInputs } from './envelope-material.ts';

/** Live A8 display controls exposed as `renderer.envelopeStyle`. */
export interface EnvelopeStyle {
	/** Draw envelope overlays. Hiding skips draws without releasing GPU buffers. */
	visible: boolean;
	/** Active GPU material palette mapping logical token names to finishes. */
	palette: Palette;
	/** Derivation cut to display: `'leaves'` (3D parts) or non-negative integer depth. */
	depth: 'leaves' | number;
	/** Draw the inset core / mass volume mesh. */
	mass: boolean;
	/** Draw derived 3D facade parts (panels, openings, relief solids, glass membranes). */
	parts: boolean;
	/** Draw scope wireframe outlines. */
	wireframe: boolean;
	/** Draw root wall local `(u, v, w)` axis arrows. */
	axes: boolean;
}

/** Fixed slot capacity for logical material tokens (slot 0 = unstyled label-hash fallback). */
export const MAX_MATERIAL_SLOTS = 32;

/** Startup Envelope appearance: visible leaves with mass and parts on, wireframe and axes off. */
export const defaults = {
	visible: true,
	depth: 'leaves' as const,
	mass: true,
	parts: true,
	wireframe: false,
	axes: false
} as const;

/** Renderer-local Envelope uniforms, palette table, and draw switches (A8). */
export class EnvelopeUniforms implements EnvelopeStyle {
	private currentPalette: Palette = Object.freeze({});
	private shown: boolean = defaults.visible;
	private currentDepth: 'leaves' | number = defaults.depth;
	private showMass: boolean = defaults.mass;
	private showParts: boolean = defaults.parts;
	private showWire: boolean = defaults.wireframe;
	private showAxes: boolean = defaults.axes;
	private geoRevision = 0;

	private readonly tokenToSlot = new Map<string, number>();
	private readonly freeSlots = Array.from(
		{ length: MAX_MATERIAL_SLOTS - 1 },
		(_, i) => MAX_MATERIAL_SLOTS - 1 - i
	);
	private readonly colors: Color[];
	private readonly surfaces: Vector2[];
	private readonly patterns: Vector4[];
	private readonly colorNodeTable: ReturnType<typeof uniformArray<'color'>>;
	private readonly surfaceNodeTable: ReturnType<typeof uniformArray<'vec2'>>;
	private readonly patternNodeTable: ReturnType<typeof uniformArray<'vec4'>>;

	/** Initializes fixed-size TSL `uniformArray` tables for color, surface finish, and patterns. */
	constructor(initialPalette: Palette = {}) {
		this.colors = Array.from({ length: MAX_MATERIAL_SLOTS }, () => new Color(DEFAULT_COLOR));
		this.surfaces = Array.from(
			{ length: MAX_MATERIAL_SLOTS },
			() => new Vector2(DEFAULT_ROUGHNESS, DEFAULT_METALNESS)
		);
		this.patterns = Array.from({ length: MAX_MATERIAL_SLOTS }, () => new Vector4(0, 1, 0, 1));
		this.colorNodeTable = uniformArray(this.colors, 'color');
		this.surfaceNodeTable = uniformArray(this.surfaces, 'vec2');
		this.patternNodeTable = uniformArray(this.patterns, 'vec4');
		this.replacePalette(initialPalette);
	}

	/** Monotonic version incremented only on `depth` changes or opaque/translucent token flips. */
	get geometryVersion(): number {
		return this.geoRevision;
	}

	get visible(): boolean {
		return this.shown;
	}
	set visible(value: boolean) {
		this.shown = checkedBool('visible', value);
	}

	get mass(): boolean {
		return this.showMass;
	}
	set mass(value: boolean) {
		this.showMass = checkedBool('mass', value);
	}

	get parts(): boolean {
		return this.showParts;
	}
	set parts(value: boolean) {
		this.showParts = checkedBool('parts', value);
	}

	get wireframe(): boolean {
		return this.showWire;
	}
	set wireframe(value: boolean) {
		this.showWire = checkedBool('wireframe', value);
	}

	get axes(): boolean {
		return this.showAxes;
	}
	set axes(value: boolean) {
		this.showAxes = checkedBool('axes', value);
	}

	get depth(): 'leaves' | number {
		return this.currentDepth;
	}
	set depth(value: 'leaves' | number) {
		if (value !== 'leaves' && (!Number.isInteger(value) || value < 0)) {
			throw new RangeError("depth must be 'leaves' or a non-negative integer");
		}
		if (value === this.currentDepth) return;
		this.currentDepth = value;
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
		if (!token) return 0;
		return this.tokenToSlot.get(token) ?? 0;
	}

	/** Builds a TSL material reading live palette slots and optional metric surface patterns. */
	createMaterial(inputs: MaterialInputs = {}): MeshStandardNodeMaterial {
		return createEnvelopeMaterial(
			{
				colors: this.colorNodeTable,
				surfaces: this.surfaceNodeTable,
				patterns: this.patternNodeTable
			},
			inputs
		);
	}

	private replacePalette(next: unknown): void {
		const clean = parsePalette(next, MAX_MATERIAL_SLOTS - 1);
		const prev = this.currentPalette;
		const removed = this.releaseRemovedTokens(clean);
		const changed = this.applyEntries(clean, prev);
		this.currentPalette = Object.freeze(clean);
		if (removed || changed) this.geoRevision++;
	}

	private releaseRemovedTokens(clean: Readonly<Record<string, Finish>>): boolean {
		let removed = false;
		for (const [token, slot] of [...this.tokenToSlot.entries()]) {
			if (Object.hasOwn(clean, token)) continue;
			this.resetSlot(slot);
			this.tokenToSlot.delete(token);
			this.freeSlots.push(slot);
			removed = true;
		}
		return removed;
	}

	private applyEntries(clean: Readonly<Record<string, Finish>>, prev: Palette): boolean {
		let changed = false;
		for (const [token, finish] of Object.entries(clean)) {
			const existing = this.tokenToSlot.get(token);
			const slot = existing ?? this.allocateSlot(token);
			const flipped = isTranslucentFinish(prev[token]) !== isTranslucentFinish(finish);
			if (existing === undefined || flipped) changed = true;
			this.applyFinish(slot, finish);
		}
		return changed;
	}

	private allocateSlot(token: string): number {
		const slot = this.freeSlots.pop();
		if (slot === undefined) throw new RangeError('Material slot pool exhausted');
		this.tokenToSlot.set(token, slot);
		return slot;
	}

	private resetSlot(slot: number): void {
		this.colors[slot].setHex(DEFAULT_COLOR);
		this.surfaces[slot].set(DEFAULT_ROUGHNESS, DEFAULT_METALNESS);
		this.patterns[slot].set(0, 1, 0, 1);
	}

	private applyFinish(slot: number, finish: Finish): void {
		this.colors[slot].setHex(finish.color);
		this.surfaces[slot].set(
			finish.roughness ?? DEFAULT_ROUGHNESS,
			finish.metalness ?? DEFAULT_METALNESS
		);
		const pattern: SurfacePattern = finish.pattern ?? 'none';
		this.patterns[slot].set(
			PATTERN_IDS[pattern],
			finish.patternScale ?? DEFAULT_PATTERN_SCALE[pattern],
			finish.patternStrength ?? DEFAULT_PATTERN_STRENGTH,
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
