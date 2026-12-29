/** Paints of all emitted parts: a surface, a semantic color and a baked shade. */

import { TUBE_COLOR, TUBE_SURFACE, type TubeColor, type TubeSurface } from './tube-surfaces.ts';

/** Material of one emitted part. */
export interface TubePaint {
	readonly surface: TubeSurface;
	readonly color: TubeColor;
	/** `matMeta.w`, `1` by default. */
	readonly shade?: number;
	/** Writes the opaque role `distant` instead of the role of the surface. */
	readonly isDistant?: boolean;
}

/** Paints with a fixed color slot. */
export const PAINT = Object.freeze({
	concrete: { surface: TUBE_SURFACE.concrete, color: TUBE_COLOR.concrete },
	roof: { surface: TUBE_SURFACE.concrete, color: TUBE_COLOR.charcoal, shade: 0.9 },
	soffit: { surface: TUBE_SURFACE.concrete, color: TUBE_COLOR.concrete, shade: 0.5 },
	steel: { surface: TUBE_SURFACE.frame, color: TUBE_COLOR.frame },
	mullion: { surface: TUBE_SURFACE.frame, color: TUBE_COLOR.charcoal, shade: 0.85 },
	stainless: { surface: TUBE_SURFACE.stainless, color: TUBE_COLOR.stainless },
	hardware: { surface: TUBE_SURFACE.hardware, color: TUBE_COLOR.charcoal },
	grate: { surface: TUBE_SURFACE.grate, color: TUBE_COLOR.charcoal },
	louver: { surface: TUBE_SURFACE.louver, color: TUBE_COLOR.charcoal, shade: 0.4 },
	skin: { surface: TUBE_SURFACE.corrugated, color: TUBE_COLOR.skin, shade: 0.8 },
	glass: { surface: TUBE_SURFACE.glass, color: TUBE_COLOR.skin },
	fluted: { surface: TUBE_SURFACE.fluted, color: TUBE_COLOR.frame },
	capsule: { surface: TUBE_SURFACE.capsule, color: TUBE_COLOR.frame }
} satisfies Record<string, TubePaint>);

/** Painted duct in a semantic color. */
export function ductPaint(color: TubeColor): TubePaint {
	return { surface: TUBE_SURFACE.duct, color };
}

/** Painted steel in a semantic color. */
export function steelPaint(color: TubeColor): TubePaint {
	return { surface: TUBE_SURFACE.frame, color };
}
