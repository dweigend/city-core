/**
 * Material contract between the tube meshes and their shader.
 *
 * `matMeta` of every vertex is `(role, surface, color, shade)`:
 * - `x`: `MaterialRole` from `roleOf()`. Only glass surfaces use `glass`, so merged streams stay
 *   separable. `distant` marks opaque LOD 2 walls, whose `uv.x` counts bays and `uv.y` storeys while
 *   `y` and `z` name the skin that the shader imitates.
 * - `y`: `TUBE_SURFACE`.
 * - `z`: `TUBE_COLOR`.
 * - `w`: scalar in `[0, 1]`. Opaque: ambient occlusion, `1` is open. Glass: stable glow roll.
 *
 * All other UVs are meters: wall-local `(x, y)` on flat parts and `(around, along)` on pipes.
 */

import { MaterialRole } from '../facade/facade-types.ts';

/** Surface subtype written to `matMeta.y`. */
export const TUBE_SURFACE = Object.freeze({
	concrete: 0,
	/** Painted steel frame. */ frame: 1,
	/** Painted duct. */ duct: 2,
	/** Ribbed stainless steel. */ stainless: 3,
	/** Corrugated metal. */ corrugated: 4,
	/** Translucent fluted polycarbonate (glass stream). */ fluted: 5,
	/** Dark louver grille. */ louver: 6,
	/** Catwalk grate. */ grate: 7,
	/** Collar and pin hardware. */ hardware: 8,
	/** Architectural glass (glass stream). */ glass: 9,
	/** Capsule and interior glow glass (glass stream). */ capsule: 10
} as const);
export type TubeSurface = (typeof TUBE_SURFACE)[keyof typeof TUBE_SURFACE];

/** Semantic color slot written to `matMeta.z`; palettes recolor the slots live. */
export const TUBE_COLOR = Object.freeze({
	concrete: 0,
	/** White or silver frame. */ frame: 1,
	/** Dark petrol skin. */ skin: 2,
	/** Air ducts. */ blue: 3,
	/** Circulation, red or coral. */ red: 4,
	/** Electricity. */ yellow: 5,
	/** Water. */ green: 6,
	/** Warm orange. */ orange: 7,
	stainless: 8,
	/** Charcoal hardware. */ charcoal: 9
} as const);
export type TubeColor = (typeof TUBE_COLOR)[keyof typeof TUBE_COLOR];

/** View layer of a surface, for the isolated structure, services and skin views of the shader. */
export type TubeLayer = 'structure' | 'services' | 'skin';

/** Layer of every surface; circulation shells and grates count as services. */
export const TUBE_SURFACE_LAYER: Readonly<Record<TubeSurface, TubeLayer>> = Object.freeze({
	[TUBE_SURFACE.concrete]: 'skin',
	[TUBE_SURFACE.frame]: 'structure',
	[TUBE_SURFACE.duct]: 'services',
	[TUBE_SURFACE.stainless]: 'services',
	[TUBE_SURFACE.corrugated]: 'skin',
	[TUBE_SURFACE.fluted]: 'skin',
	[TUBE_SURFACE.louver]: 'services',
	[TUBE_SURFACE.grate]: 'services',
	[TUBE_SURFACE.hardware]: 'structure',
	[TUBE_SURFACE.glass]: 'skin',
	[TUBE_SURFACE.capsule]: 'services'
});

const SURFACE_ROLES: Readonly<Record<TubeSurface, MaterialRole>> = Object.freeze({
	[TUBE_SURFACE.concrete]: MaterialRole.plinth,
	[TUBE_SURFACE.frame]: MaterialRole.metal,
	[TUBE_SURFACE.duct]: MaterialRole.accent,
	[TUBE_SURFACE.stainless]: MaterialRole.trim,
	[TUBE_SURFACE.corrugated]: MaterialRole.wall,
	[TUBE_SURFACE.fluted]: MaterialRole.glass,
	[TUBE_SURFACE.louver]: MaterialRole.spandrel,
	[TUBE_SURFACE.grate]: MaterialRole.roof,
	[TUBE_SURFACE.hardware]: MaterialRole.timber,
	[TUBE_SURFACE.glass]: MaterialRole.glass,
	[TUBE_SURFACE.capsule]: MaterialRole.glass
});

/** Shared `MaterialRole` of a surface. */
export function roleOf(surface: TubeSurface): MaterialRole {
	return SURFACE_ROLES[surface];
}

/** Whether a surface belongs to the glass stream. */
export function isGlassSurface(surface: TubeSurface): boolean {
	return SURFACE_ROLES[surface] === MaterialRole.glass;
}
