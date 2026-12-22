/** Public `grammars.industrial` namespace: factory facades meshed from the volume tiers. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { EnvelopeAttributes } from '../../envelope/envelope-scope.ts';
import { resolvePresetOrPatch } from '../facade/facade-schema.ts';
import type {
	FacadeBuildOptions,
	FacadeGrammar,
	FacadeLod,
	FacadeMesh,
	FacadePlan
} from '../facade/facade-types.ts';
import { buildIndustrial, industrialGeometryKey } from './industrial-build.ts';
import type { IndustrialParams } from './industrial-params.ts';
import {
	INDUSTRIAL_PRESETS,
	type IndustrialPresetName,
	sampleIndustrial
} from './industrial-presets.ts';
import { extractIndustrial, INDUSTRIAL_SCHEMA, validateIndustrial } from './industrial-schema.ts';

/** Industrial facade grammar with discrete component modes. */
export const industrial = Object.freeze({
	...INDUSTRIAL_SCHEMA,
	/** Six curated designs. */
	presets: INDUSTRIAL_PRESETS,
	/** The derived seed only drives shader detail (A8). */
	seedCadence: 'uniform' as const,
	/** Steps of `detailLevel` within one detail tier keep the built meshes. */
	geometryKey: (params: EnvelopeAttributes, lod: FacadeLod) =>
		industrialGeometryKey(extractIndustrial(params), lod),
	/** Throws `RangeError` for unknown keys or invalid values. */
	validate: validateIndustrial,
	/** Reads complete coordinates from Envelope params. */
	extract: extractIndustrial,
	/** Rolls a complete design from an unsigned 32-bit integer. */
	sample: sampleIndustrial,
	resolve,
	build
}) satisfies FacadeGrammar<IndustrialParams, IndustrialPresetName>;

/**
 * Resolves a preset name or coordinate patch into Envelope inputs.
 *
 * @param input - Preset name, or a partial design merged over `defaults`.
 * @returns A plan ready to spread into `new Envelope({...})`.
 * @throws RangeError for an unknown preset or an invalid patch.
 */
function resolve(input: IndustrialPresetName | Partial<IndustrialParams> = {}): FacadePlan {
	const params = resolvePresetOrPatch<IndustrialParams, IndustrialPresetName>(
		INDUSTRIAL_SCHEMA,
		INDUSTRIAL_PRESETS,
		input
	);
	return Object.freeze({ facade: INDUSTRIAL_SCHEMA.name, params, rules: Object.freeze({}) });
}

/**
 * Builds opaque and clear facade streams for an Envelope from its params (or `options.params`).
 *
 * @param envelope - Source volume; party edges (`edgeRole: 'party'`) stay blank.
 * @param options - Level of detail and optional live coordinate override.
 * @returns Opaque and glass streams in world meters plus counts.
 * @throws RangeError when a coordinate or the LOD is invalid.
 */
function build(envelope: Envelope, options: FacadeBuildOptions = {}): FacadeMesh {
	const lod = options.lod ?? 0;
	if (lod !== 0 && lod !== 1 && lod !== 2) throw new RangeError('Industrial lod must be 0, 1 or 2');
	return buildIndustrial(envelope, extractIndustrial(options.params ?? envelope.params), lod);
}
