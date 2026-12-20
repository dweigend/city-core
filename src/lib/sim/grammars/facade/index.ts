/** Shared facade builder kit: material roles, metric wall frame, mesh writer and corner profiles. */

export { type CornerCuts, cornerCut, sweepProfile } from './corner-profile.ts';
export {
	type FacadeBuildOptions,
	type FacadeLod,
	type FacadeMesh,
	type FacadeMeshBuffers,
	type FacadeParameterDescriptor,
	type FacadePlan,
	type FacadeStats,
	MaterialRole
} from './facade-types.ts';
export { MeshWriter } from './mesh-writer.ts';
export { Face, Surface } from './surface-frame.ts';
