/** Public `grammars.historic` namespace: continuous historicist facades from Gründerzeit to revival. */

import type { Envelope } from '../../envelope/envelope.ts';
import { resolvePresetOrPatch } from '../facade/facade-schema.ts';
import type {
	FacadeBuildOptions,
	FacadeGrammar,
	FacadeMesh,
	FacadePlan
} from '../facade/facade-types.ts';
import { buildHistoric } from './historic-build.ts';
import type { HistoricParams } from './historic-params.ts';
import { HISTORIC_PRESETS, type HistoricPresetName } from './historic-presets.ts';
import {
	extractHistoric,
	HISTORIC_SCHEMA,
	lerpHistoric,
	validateHistoric
} from './historic-schema.ts';

/** Continuous historicist facade grammar (Gründerzeit, Beaux-Arts, revival styles). */
export const historic = Object.freeze({
	...HISTORIC_SCHEMA,
	/** Fourteen reference plates; any pair interpolates. */
	presets: HISTORIC_PRESETS,
	/** Throws `RangeError` for unknown keys or out-of-range values. */
	validate: validateHistoric,
	/** Reads complete coordinates from Envelope params. */
	extract: extractHistoric,
	/** Interpolates two coordinate sets; `t` is clamped to [0, 1]. */
	lerp: lerpHistoric,
	resolve,
	build
}) satisfies FacadeGrammar<HistoricParams, HistoricPresetName>;

/**
 * Resolves a preset name or coordinate patch into Envelope inputs.
 *
 * @param input - Preset name, or a partial coordinate set merged over `defaults`.
 * @returns A plan ready to spread into `new Envelope({...})`.
 * @throws RangeError for an unknown preset or an invalid patch.
 */
function resolve(input: HistoricPresetName | Partial<HistoricParams> = {}): FacadePlan {
	const params = resolvePresetOrPatch<HistoricParams, HistoricPresetName>(
		HISTORIC_SCHEMA,
		HISTORIC_PRESETS,
		input
	);
	return Object.freeze({ facade: HISTORIC_SCHEMA.name, params, rules: Object.freeze({}) });
}

/**
 * Builds indexed facade meshes for an Envelope from its params (or `options.params`).
 *
 * @param envelope - Source walls; party edges (`edgeRole: 'party'`) stay blank.
 * @param options - Level of detail and optional live coordinate override.
 * @returns Opaque and glass streams in world meters plus counts.
 * @throws RangeError when a coordinate or the LOD is invalid.
 */
function build(envelope: Envelope, options: FacadeBuildOptions = {}): FacadeMesh {
	const lod = options.lod ?? 0;
	if (lod !== 0 && lod !== 1 && lod !== 2) throw new RangeError('Historic lod must be 0, 1 or 2');
	return buildHistoric(envelope, extractHistoric(options.params ?? envelope.params), lod);
}
