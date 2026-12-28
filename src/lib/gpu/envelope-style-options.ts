/** Public contract and startup values of `renderer.envelopeStyle` (A8). */

import type { Palette } from '../sim/envelope/grammar-rules.ts';
import type { EnvelopeLodStyle } from './envelope-lod.ts';
import type { EnvelopeOverrides } from './facades/facade-overrides.ts';

/** Relief names in menu order. A field change selects a different GPU program. */
export const ANALYTIC_FIELDS = ['fillet', 'menger', 'twist'] as const;
export type AnalyticField = (typeof ANALYTIC_FIELDS)[number];

/** Renderer of Brutalist facades: meshed grammar output, or one building marched per pixel. */
export type EnvelopeView = 'mesh' | 'analytic';

/** Accepted values of `EnvelopeStyle.view`. */
export const ENVELOPE_VIEWS: readonly EnvelopeView[] = ['mesh', 'analytic'];

/** Live A8 display controls exposed as `renderer.envelopeStyle`. */
export interface EnvelopeStyle {
	/** Draw envelope overlays. Hiding skips draws without releasing GPU buffers. */
	visible: boolean;
	/** Live uniform-cadence grammar overrides (`warmth`, `chroma`); `null` keeps authored values. */
	get overrides(): EnvelopeOverrides;
	/** Replaces every override from a partial patch; omitted keys return to `null`. */
	set overrides(patch: Partial<EnvelopeOverrides>);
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
	/**
	 * `'analytic'` marches the first supported Brutalist Envelope below native resolution. The mesh
	 * stays the truth for builds, JSON and shadows, and draws every unsupported building.
	 */
	view: EnvelopeView;
	/**
	 * Relief of the analytic view: rounded openings, a three-level sponge or twisted stories. A change
	 * releases the active program and compiles the next one on its first frame.
	 */
	analyticField: AnalyticField;
	/** Why an analytic view currently draws the mesh, or null. Updated by each render. */
	readonly analyticFallback: string | null;
	/** Live camera LOD thresholds of instanced `EnvelopeSet` draws. */
	readonly lod: EnvelopeLodStyle;
}

/** Startup Envelope appearance: visible leaves with mass and parts on, wireframe and axes off. */
export const defaults = {
	visible: true,
	depth: 'leaves' as const,
	mass: true,
	parts: true,
	wireframe: false,
	axes: false,
	view: 'mesh',
	analyticField: 'fillet'
} as const;
