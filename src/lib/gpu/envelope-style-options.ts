/** Public contract and startup values of `renderer.envelopeStyle` (A8). */

import type { Palette } from '../sim/envelope/grammar-rules.ts';
import type { EnvelopeLodStyle } from './envelope-lod.ts';
import type { EnvelopeOverrides } from './facades/facade-overrides.ts';

/** Live A8 display controls exposed as `renderer.envelopeStyle`. */
export interface EnvelopeStyle {
	/** Draw envelope overlays. Hiding skips draws without releasing GPU buffers. */
	visible: boolean;
	/** Live uniform-cadence grammar overrides (`warmth`, `chroma`); `null` keeps authored values. */
	get overrides(): EnvelopeOverrides;
	/** Replaces every override from a partial patch; omitted keys return to `null`. */
	set overrides(patch: Partial<EnvelopeOverrides>);
	/** Alias of `overrides.chroma`, kept for Spectrum callers. */
	spectrumChroma: number | null;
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
	axes: false
} as const;
