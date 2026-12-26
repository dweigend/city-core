/** Public headless grammar for cast-concrete facades. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { EnvelopeAttributes } from '../../envelope/envelope-scope.ts';
import { resolveFacade } from '../facade/facade-schema.ts';
import type {
	FacadeBuildOptions,
	FacadeGrammar,
	FacadeLod,
	FacadeMesh,
	FacadePlan
} from '../facade/facade-types.ts';
import type { BrutalistParams } from './brutalist-params.ts';
import { BRUTALIST_PRESETS, type BrutalistPresetName } from './brutalist-presets.ts';
import { BRUTALIST_SCHEMA, extractBrutalist, validateBrutalist } from './brutalist-schema.ts';
import { buildMonolith } from './monolith.ts';

const { parameters } = BRUTALIST_SCHEMA;
const structural = (Object.keys(parameters) as (keyof BrutalistParams)[]).filter(
	(key) => parameters[key].cadence !== 'uniform'
);

/** Brutalist parameters, plans, and the headless Monolith mesh builder. */
export const brutalist = Object.freeze({
	...BRUTALIST_SCHEMA,
	presets: BRUTALIST_PRESETS,
	validate: validateBrutalist,
	extract: extractBrutalist,
	resolve,
	build,
	geometryKey
}) satisfies FacadeGrammar<BrutalistParams, BrutalistPresetName>;

/** Resolves a frozen preset or validated patch into authored Envelope inputs. */
function resolve(input: BrutalistPresetName | Partial<BrutalistParams> = {}): FacadePlan {
	if (typeof input !== 'string') validateBrutalist(input);
	return resolveFacade<BrutalistParams, BrutalistPresetName>(
		BRUTALIST_SCHEMA,
		BRUTALIST_PRESETS,
		input
	);
}

/** Applies an override over authored parameters before meshing the Envelope. */
function build(envelope: Envelope, { lod = 0, params = {} }: FacadeBuildOptions = {}): FacadeMesh {
	checkLod(lod);
	validateBrutalist(params);
	const design = extractBrutalist({ ...envelope.params, ...params });
	if (design.system !== 'monolith') {
		throw new RangeError(`Brutalist system '${design.system}' is unavailable in M3a`);
	}
	return buildMonolith(envelope, design, lod);
}

/** Keys one LOD from the effective parameters, excluding live shading controls. */
function geometryKey(attrs: EnvelopeAttributes, lod: FacadeLod): string {
	checkLod(lod);
	const params = extractBrutalist(attrs);
	return [lod, ...structural.map((key) => params[key])].join('/');
}

function checkLod(lod: FacadeLod): void {
	if (lod !== 0 && lod !== 1 && lod !== 2) throw new RangeError('Brutalist lod must be 0, 1 or 2');
}
