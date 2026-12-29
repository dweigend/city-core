/** Public headless tube facade grammar satisfying the shared `FacadeGrammar` contract. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { EnvelopeAttributes } from '../../envelope/envelope-scope.ts';
import { buildLod, resolveFacade } from '../facade/facade-schema.ts';
import type {
	FacadeBuildOptions,
	FacadeGrammar,
	FacadeLod,
	FacadeMesh,
	FacadePlan
} from '../facade/facade-types.ts';
import { emitTube } from './plan/emit-plan.ts';
import { planTube, type TubePlan } from './plan/tube-plan.ts';
import type { TubeParams } from './tube-params.ts';
import { TUBE_PRESETS, type TubePresetName } from './tube-presets.ts';
import { sampleTube } from './tube-sample.ts';
import { extractTube, lerpTube, TUBE_SCHEMA, validateTube } from './tube-schema.ts';

const { parameters } = TUBE_SCHEMA;
const structuralKeys = (Object.keys(parameters) as (keyof TubeParams)[]).filter(
	(key) => parameters[key].cadence !== 'uniform'
);

/** Tube facade grammar parameters, presets, validation, interpolation, sampling and mesh builder. */
export const tube = Object.freeze({
	...TUBE_SCHEMA,
	presets: TUBE_PRESETS,
	validate: (patch: unknown): void => validateTube(patch),
	extract: extractTube,
	/** Interpolates two tube designs into a valid one; `t` is clamped to `[0, 1]`. */
	lerp: lerpTube,
	/** Deterministically rolls a complete coherent design from an unsigned 32-bit seed. */
	sample: sampleTube,
	resolve,
	build,
	geometryKey,
	plan
}) satisfies FacadeGrammar<TubeParams, TubePresetName>;

/** Resolves a preset name or validated partial patch into Envelope inputs. */
function resolve(input: TubePresetName | Partial<TubeParams> = {}): FacadePlan {
	return resolveFacade<TubeParams, TubePresetName>(TUBE_SCHEMA, TUBE_PRESETS, input);
}

/** Builds indexed opaque and glass streams for one Envelope at the requested LOD. */
function build(envelope: Envelope, options: FacadeBuildOptions = {}): FacadeMesh {
	const lod = buildLod('tube', options);
	const { params = {} } = options;
	validateTube(params);
	const design = extractTube({ ...envelope.params, ...params });
	return emitTube(planTube(envelope, design), lod);
}

/** Keys one LOD from all non-uniform parameters so live uniform edits never rebuild meshes. */
function geometryKey(attrs: EnvelopeAttributes, lod: FacadeLod): string {
	buildLod('tube', { lod });
	const params = extractTube(attrs);
	return [lod, ...structuralKeys.map((key) => params[key])].join('/');
}

/** Solves the LOD-independent plan that all meshes of an Envelope share. */
function plan(envelope: Envelope): TubePlan {
	return planTube(envelope, extractTube(envelope.params));
}
