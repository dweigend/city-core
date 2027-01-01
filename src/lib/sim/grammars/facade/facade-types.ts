/** Shared contracts for facade grammars: material roles, LODs, plans, parameters and mesh output. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { EnvelopeAttributes, Scope } from '../../envelope/envelope-scope.ts';
import type { Palette, RuleMap } from '../../envelope/grammar-rules.ts';

/** Neutral material slots written to `matMeta.x`; renderers map each slot to a shader branch. */
export const MaterialRole = Object.freeze({
	/** Main wall surface (plaster, ashlar or brick). */ wall: 0,
	/** Stone trim: surrounds, sills, courses and copings. */ trim: 1,
	/** Contrasting accent: pilasters, quoins and banding. */ accent: 2,
	/** Rusticated or stone base. */ plinth: 3,
	/** Exposed carpentry: half-timbering, mullions and brackets. */ timber: 4,
	/** Roof covering of mansards, gables and eaves. */ roof: 5,
	/** Wrought or cast metal: railings and consoles. */ metal: 6,
	/** Dark infill below or between openings. */ spandrel: 7,
	/** Door leaves and other wooden fittings. */ door: 8,
	/** Window panes: opaque parallax in `opaque`, clear glazing in `glass`. */ glass: 9,
	/** Flat procedural facade cell drawn at distance (LOD 2). */ distant: 10
} as const);
export type MaterialRole = (typeof MaterialRole)[keyof typeof MaterialRole];
/** Role that `Envelope.surfaces` can style. Distant cells take the finishes of the near roles. */
export type SurfaceRole = Exclude<keyof typeof MaterialRole, 'distant'>;

/** Level of detail: `0` full relief, `1` reduced relief, `2` flat procedural cells. */
export type FacadeLod = 0 | 1 | 2;

/** One indexed triangle stream; typed arrays are tight prefixes without a final copy. */
export interface FacadeMeshBuffers {
	/** World-space XYZ in meters. */
	readonly positions: Float32Array;
	/** Unit XYZ vertex normals. */
	readonly normals: Float32Array;
	/** Grammar-specific coordinates, including metric walls, normalized panes and story indices. */
	readonly uvs: Float32Array;
	/** `(role, ...)` where `matMeta.x` is `MaterialRole` and `yzw` are grammar-specific. */
	readonly matMeta: Float32Array;
	/** Counterclockwise outward-facing triangles. */
	readonly indices: Uint32Array;
	/** Number of position, normal, UV and material records in this stream. */
	readonly vertexCount: number;
	/** Number of indexed triangles in this stream. */
	readonly triangleCount: number;
}

/** Counts describing one facade build. */
export interface FacadeStats {
	/** Walls with a dressed facade (party walls excluded). */
	readonly walls: number;
	/** Horizontal divisions counted by the grammar across the dressed walls. */
	readonly bays: number;
	/** Story count reported by the grammar across all tiers. */
	readonly floors: number;
	/** Openings counted by the grammar at the requested level of detail. */
	readonly openings: number;
	/** Combined opaque and glass vertex count, including splits at hard edges. */
	readonly vertices: number;
	/** Combined opaque and glass triangle count. */
	readonly triangles: number;
}

/** Built facade: opaque relief and glazing as separate streams. */
export interface FacadeMesh {
	/** Solid surfaces and any glazing shaded as part of the opaque pass. */
	readonly opaque: FacadeMeshBuffers;
	/** Separate pane geometry, possibly empty. The grammar determines its shading. */
	readonly glass: FacadeMeshBuffers;
	/** Counts for this build across both streams. */
	readonly stats: FacadeStats;
}

interface FacadeParameter {
	readonly label: string;
	/** `layout` rebuilds bays/stories, `geometry` rebuilds relief, `uniform` only changes shading. */
	readonly cadence: 'layout' | 'geometry' | 'uniform';
}

/** Slider for a continuous grammar coordinate with inclusive bounds. */
export interface FacadeNumberParameter extends FacadeParameter {
	readonly type: 'number';
	readonly range: readonly [number, number];
	/** Suggested slider step. */
	readonly step: number;
}

/** Toggle with the numeric bounds used by existing controls. */
export interface FacadeBooleanParameter extends FacadeParameter {
	readonly type: 'boolean';
	readonly range: readonly [0, 1];
	readonly step: 1;
}

/** Menu of accepted string values. */
export interface FacadeChoiceParameter extends FacadeParameter {
	readonly type: 'choice';
	readonly options: readonly string[];
}

/** UI and cadence description of one grammar parameter (A8). */
export type FacadeParameterDescriptor =
	| FacadeNumberParameter
	| FacadeBooleanParameter
	| FacadeChoiceParameter;

/** Descriptors of every parameter in `Params`, also readable by plain string key. */
export type ParameterMap<Params extends object> = Readonly<
	Record<string, FacadeParameterDescriptor> &
		Record<Extract<keyof Params, string>, FacadeParameterDescriptor>
>;

/**
 * Envelope inputs of `resolve()` for `new Envelope({...})` or `setValues()`. `facade`, `rules`
 * and `surfaces` are always present, so a plan replaces the whole previous design. Plans never
 * set `floorHeight`, so an Envelope keeps its own across the switch.
 */
export interface GrammarPlan {
	/** Mesh grammar stored as `Envelope.facade`; `undefined` lets `rules` derive the parts. */
	readonly facade: string | undefined;
	/** Grammar coordinates stored as `Envelope.params`. */
	readonly params: EnvelopeAttributes;
	/** Rules stored as `Envelope.rules`; empty for mesh grammars. */
	readonly rules: RuleMap;
	/** Finishes stored as `Envelope.surfaces`; empty when the grammar colors itself by `params`. */
	readonly surfaces: Palette;
}

/** Names of the grammars that mesh an Envelope, as stored in `Envelope.facade`. */
export type FacadeName = 'historic' | 'industrial' | 'brutalist' | 'eco' | 'tube';

/** Plan of a grammar that meshes the Envelope itself; `facade` is the grammar name. */
export type FacadePlan = GrammarPlan & { readonly facade: string };

/** Options for a grammar's `build()`. */
export interface FacadeBuildOptions {
	/** Level of detail (default `0`). */
	readonly lod?: FacadeLod;
	/** Validated patch merged over `envelope.params`; unknown keys throw `RangeError`. */
	readonly params?: EnvelopeAttributes;
}

/** Contract shared by every grammar: named parameters, presets and a plan for one Envelope. */
export interface GrammarDefinition<
	Params extends object,
	PresetName extends string,
	Plan extends GrammarPlan
> {
	/** Stable grammar name, equal to its key in `grammars`. */
	readonly name: string;
	/** Complete parameters used for every unset value. */
	readonly defaults: Readonly<Params>;
	/** Label, accepted values and A8 cadence per parameter. */
	readonly parameters: ParameterMap<Params>;
	/** Complete named parameter sets. */
	readonly presets: Readonly<Record<PresetName, Readonly<Params>>>;
	/** Throws `RangeError` for unknown keys or invalid values. */
	validate(patch: unknown): void;
	/** Resolves a preset name or a patch over `defaults` into Envelope inputs. */
	resolve(input?: PresetName | Partial<Params>): Plan;
}

/** Grammar whose parameters are stored in `Envelope.params`. */
export interface CoordinateGrammar<
	Params extends object,
	PresetName extends string,
	Plan extends GrammarPlan
> extends GrammarDefinition<Params, PresetName, Plan> {
	/** Reads complete coordinates from Envelope params, ignoring unrelated keys. */
	extract(attrs: EnvelopeAttributes): Params;
	/**
	 * Interpolates two designs into a valid one; `t` is clamped to [0, 1]. Switches and menus change
	 * at the midpoint.
	 */
	lerp(a: Readonly<Params>, b: Readonly<Params>, t: number): Params;
	/** Rolls a complete design from an unsigned 32-bit integer; equal rolls give equal designs. */
	sample(roll: number): Params;
}

/** Rule grammar whose cells open by parameters instead of by named opening parts. */
export interface ApertureGrammar {
	/** Open share in [0, 1] of each leaf that this grammar owns, zero when closed. */
	apertures(envelope: Envelope): ReadonlyMap<Scope, number>;
}

/** Reach of a facade in front of its wall planes in meters. Neighboring layers keep clear of it. */
export interface FacadeProjection {
	/** Relief of the plain wall. */
	readonly wall: number;
	/** Lip at the wall top. */
	readonly ledge: number;
	/** Steps or planted bank at the foot of ground walls. */
	readonly footing: number;
}

/** Contract of a grammar that meshes a whole Envelope. The renderer depends on nothing else. */
export interface FacadeGrammar<Params extends object = object, PresetName extends string = string>
	extends CoordinateGrammar<Params, PresetName, FacadePlan> {
	/** Which buffers or uniforms depend on the seed. Defaults to geometry. */
	readonly seedCadence?: 'geometry' | 'uniform';
	/**
	 * Identifies the parameters behind one LOD: equal keys build equal streams of an Envelope, so
	 * renderers keep its buffers. Parameters with the cadence `uniform` never change it.
	 */
	geometryKey(params: EnvelopeAttributes, lod: FacadeLod): string;
	/** Reach in front of the walls. Readers assume a shallow relief without it. */
	projection?(params: EnvelopeAttributes): FacadeProjection;
	/**
	 * Tells real apertures from other faces with the role `glass` or `door`, such as algae tubes.
	 * `phase` is `matMeta.z`. Without it every such face is an aperture.
	 */
	isAperture?(role: MaterialRole, phase: number): boolean;
	/** Builds the indexed streams of one Envelope from its params and the patch in `options`. */
	build(envelope: Envelope, options?: FacadeBuildOptions): FacadeMesh;
}
