/** Live Envelope uniforms (A8). Depth and palette slot or transparency changes rebuild draws. */

import type { Palette } from '../sim/envelope/grammar-rules.ts';
import { parsePalette } from '../sim/envelope/surface-finish.ts';
import { EnvelopeLodSettings } from './envelope-lod.ts';
import { EnvelopePalette } from './envelope-palette.ts';
import * as options from './envelope-style-options.ts';
import {
	assignOverrides,
	createOverrides,
	type EnvelopeOverrides
} from './facades/facade-overrides.ts';

export type { EnvelopeLodStyle } from './envelope-lod.ts';
export type { MaterialInputs } from './envelope-material.ts';
export type { EnvelopeStyle } from './envelope-style-options.ts';
export type { EnvelopeOverrides };

/** Renderer-local Envelope uniforms, palette table, and draw switches (A8). */
export class EnvelopeUniforms implements options.EnvelopeStyle {
	private currentPalette: Palette = Object.freeze({});
	/** Slots and uniforms of `palette`, shared by every Envelope without own `surfaces`. */
	readonly paletteSlots = new EnvelopePalette();
	/** Live camera LOD thresholds of instanced `EnvelopeSet` draws. */
	readonly lod = new EnvelopeLodSettings();
	/** Set by the overlay each frame; see `EnvelopeStyle.analyticFallback`. */
	analyticFallback: string | null = null;
	private readonly live: Pick<options.EnvelopeStyle, keyof typeof options.defaults> = {
		...options.defaults
	};
	private readonly liveOverrides = createOverrides();
	private geoRevision = 0;

	/** Initializes the fixed-size palette from validated finishes. */
	constructor(initialPalette: Palette = {}) {
		this.palette = initialPalette;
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
		return this.geoRevision + this.paletteSlots.revision;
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
	get view(): options.EnvelopeView {
		return this.live.view;
	}
	set view(value: options.EnvelopeView) {
		this.live.view = checkedChoice('view', value, options.ENVELOPE_VIEWS);
	}
	get analyticField(): options.AnalyticField {
		return this.live.analyticField;
	}
	set analyticField(value: options.AnalyticField) {
		this.live.analyticField = checkedChoice('analyticField', value, options.ANALYTIC_FIELDS);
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
		const clean = parsePalette(next);
		this.paletteSlots.replace(clean);
		this.currentPalette = clean;
	}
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
