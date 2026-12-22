/** Shared grammar kit: contracts, material roles, metric wall frame, mesh writer and profiles. */

export { type CornerCuts, cornerCut, sweepProfile } from './corner-profile.ts';
export { CLADDING_KINDS, type CladdingKind, type FacadeAppearance } from './facade-appearance.ts';
export {
	type CoordinateGrammar,
	type FacadeBooleanParameter,
	type FacadeBuildOptions,
	type FacadeChoiceParameter,
	type FacadeGrammar,
	type FacadeLod,
	type FacadeMesh,
	type FacadeMeshBuffers,
	type FacadeNumberParameter,
	type FacadeParameterDescriptor,
	type FacadePlan,
	type FacadeStats,
	type GrammarDefinition,
	type GrammarPlan,
	MaterialRole,
	type ParameterMap
} from './facade-types.ts';
export { MeshWriter } from './mesh-writer.ts';
export { Face, Surface } from './surface-frame.ts';
