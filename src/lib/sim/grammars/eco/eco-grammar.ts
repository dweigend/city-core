/** Public headless eco facade grammar satisfying the shared `FacadeGrammar` contract. */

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
import { buildEco } from './eco-build.ts';
import { ECO_FAMILIES, ECO_SYSTEM_PATTERNS, type EcoParams } from './eco-params.ts';
import { ECO_PRESETS, type EcoPresetName } from './eco-presets.ts';
import { sampleEco } from './eco-sample.ts';
import { ECO_SCHEMA, extractEco, lerpEco, validateEco } from './eco-schema.ts';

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
	geometryKey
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

function checkLod(lod: FacadeLod): void {
	if (lod !== 0 && lod !== 1 && lod !== 2) throw new RangeError('Eco lod must be 0, 1 or 2');
}
