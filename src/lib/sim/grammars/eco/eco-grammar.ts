/** Public headless eco facade grammar satisfying the shared `FacadeGrammar` contract. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { EnvelopeAttributes } from '../../envelope/envelope-scope.ts';
import { buildLod, resolveFacade } from '../facade/facade-schema.ts';
import {
	type FacadeBuildOptions,
	type FacadeGrammar,
	type FacadeLod,
	type FacadeMesh,
	type FacadePlan,
	type FacadeProjection,
	MaterialRole
} from '../facade/facade-types.ts';
import { podiumReach } from './core/eco-base.ts';
import { buildEco } from './eco-build.ts';
import { ECO_FAMILIES, ECO_SYSTEM_PATTERNS, type EcoParams } from './eco-params.ts';
import { ECO_PRESETS, type EcoPresetName } from './eco-presets.ts';
import { sampleEco } from './eco-sample.ts';
import { ECO_SCHEMA, extractEco, lerpEco, validateEco } from './eco-schema.ts';

/** Phase between membrane glass (0.87) and algae culture (0.88), see `eco-build.ts`. */
const ALGAE_PHASE = 0.875;

const { parameters } = ECO_SCHEMA;
const structuralKeys = (Object.keys(parameters) as (keyof EcoParams)[]).filter(
	(key) => parameters[key].cadence !== 'uniform'
);

/** Eco facade grammar parameters, presets, validation, interpolation, sampling and mesh builder. */
export const eco = Object.freeze({
	...ECO_SCHEMA,
	presets: ECO_PRESETS,
	families: ECO_FAMILIES,
	systemPatterns: ECO_SYSTEM_PATTERNS,
	validate: (patch: unknown): void => validateEco(patch),
	extract: extractEco,
	/** Interpolates two eco designs into a valid one; `t` is clamped to `[0, 1]`. */
	lerp: lerpEco,
	/** Deterministically rolls a complete valid eco design from an unsigned 32-bit seed. */
	sample: sampleEco,
	resolve,
	build,
	geometryKey,
	projection,
	isAperture
}) satisfies FacadeGrammar<EcoParams, EcoPresetName>;

/** Resolves a preset name or validated partial patch into Envelope inputs. */
function resolve(input: EcoPresetName | Partial<EcoParams> = {}): FacadePlan {
	if (typeof input !== 'string') validateEco(input);
	return resolveFacade<EcoParams, EcoPresetName>(ECO_SCHEMA, ECO_PRESETS, input);
}

/** Builds indexed opaque and glass streams for one Envelope at the requested LOD. */
function build(envelope: Envelope, options: FacadeBuildOptions = {}): FacadeMesh {
	const lod = buildLod('eco', options);
	const { params = {} } = options;
	validateEco(params);
	const design = extractEco({ ...envelope.params, ...params });
	return buildEco(envelope, design, lod);
}

/** Keys one LOD from all non-uniform parameters so live uniform edits never rebuild meshes. */
function geometryKey(attrs: EnvelopeAttributes, lod: FacadeLod): string {
	checkLod(lod);
	const params = extractEco(attrs);
	return [lod, ...structuralKeys.map((key) => params[key])].join('/');
}

/** Planters and balconies project at the wall top, steps or a bank at the foot. */
function projection(attrs: EnvelopeAttributes): FacadeProjection {
	return { wall: 0.12, ledge: 0.55, footing: podiumReach(extractEco(attrs)) };
}

/** Eco uses `door` for nest cavities only, and algae reactors are glass without a room behind. */
function isAperture(role: MaterialRole, phase: number): boolean {
	return role === MaterialRole.glass && phase < ALGAE_PHASE;
}

function checkLod(lod: FacadeLod): void {
	if (lod !== 0 && lod !== 1 && lod !== 2) throw new RangeError('Eco lod must be 0, 1 or 2');
}
