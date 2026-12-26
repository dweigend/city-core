/** Public headless grammar for seventeen cast-concrete facade systems on any Envelope volume. */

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
import { buildBrutalist } from './brutalist-build.ts';
import type { BrutalistParams } from './brutalist-params.ts';
import { BRUTALIST_PRESETS, type BrutalistPresetName } from './brutalist-presets.ts';
import { sampleBrutalist } from './brutalist-sample.ts';
import {
	BRUTALIST_SCHEMA,
	extractBrutalist,
	lerpBrutalist,
	validateBrutalist
} from './brutalist-schema.ts';

const { parameters } = BRUTALIST_SCHEMA;
const structural = (Object.keys(parameters) as (keyof BrutalistParams)[]).filter(
	(key) => parameters[key].cadence !== 'uniform'
);

/** Brutalist parameters, plans, and the headless Brutalist mesh builder. */
export const brutalist = Object.freeze({
	...BRUTALIST_SCHEMA,
	presets: BRUTALIST_PRESETS,
	validate: validateBrutalist,
	extract: extractBrutalist,
	/** Interpolates two designs into a valid one; `t` is clamped to [0, 1]. */
	lerp: lerpBrutalist,
	/** Rolls a complete design from an unsigned 32-bit integer. */
	sample: sampleBrutalist,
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

/** Applies an override before meshing every tier of the volume. */
function build(envelope: Envelope, { lod = 0, params = {} }: FacadeBuildOptions = {}): FacadeMesh {
	checkLod(lod);
	validateBrutalist(params);
	const design = extractBrutalist({ ...envelope.params, ...params });
	return buildBrutalist(envelope, design, lod);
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
