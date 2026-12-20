/** Public `grammars.historic` namespace: continuous historicist facades from Gründerzeit to revival. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { EnvelopeAttributes } from '../../envelope/envelope-scope.ts';
import type { FacadeBuildOptions, FacadeMesh, FacadePlan } from '../facade/facade-types.ts';
import { buildHistoric } from './historic-build.ts';
import {
	HISTORIC_DEFAULTS,
	HISTORIC_RANGES,
	type HistoricParams,
	lerpHistoric
} from './historic-params.ts';
import { CLASSIC_PRESETS } from './historic-presets-classic.ts';
import { REVIVAL_PRESETS } from './historic-presets-revival.ts';
import { extractHistoric, HISTORIC_PARAMETERS, validateHistoric } from './historic-schema.ts';

/** Name stored in `Envelope.facade` by `resolve()`. */
export const HISTORIC_FACADE = 'historic';

/** All fourteen reference plates as complete coordinate sets. */
export const HISTORIC_PRESETS = Object.freeze({ ...CLASSIC_PRESETS, ...REVIVAL_PRESETS });

/** Name of a built-in historic preset. */
export type HistoricPresetName = keyof typeof HISTORIC_PRESETS;

/**
 * Resolves a preset name or coordinate patch into Envelope inputs.
 *
 * @param input - Preset name, or a partial coordinate set merged over `defaults`.
 * @returns `{ facade: 'historic', params }`, ready to spread into `new Envelope({...})`.
 * @throws RangeError for an unknown preset or an invalid patch.
 */
function resolve(input: HistoricPresetName | Partial<HistoricParams> = {}): FacadePlan {
	if (typeof input === 'string' && !Object.hasOwn(HISTORIC_PRESETS, input)) {
		throw new RangeError(`Unknown historic preset '${input}'`);
	}
	const patch = typeof input === 'string' ? HISTORIC_PRESETS[input] : input;
	validateHistoric(patch);
	const params: EnvelopeAttributes = Object.freeze({ ...HISTORIC_DEFAULTS, ...patch });
	return Object.freeze({ facade: HISTORIC_FACADE, params });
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

/** Continuous historicist facade grammar (Gründerzeit, Beaux-Arts, revival styles). */
export const historic = Object.freeze({
	/** Facade name written to `Envelope.facade`. */
	name: HISTORIC_FACADE,
	/** Neutral coordinates used for every unset value. */
	defaults: HISTORIC_DEFAULTS,
	/** Inclusive bounds of the numeric coordinates. */
	ranges: HISTORIC_RANGES,
	/** Label, range, step and A8 cadence per coordinate. */
	parameters: HISTORIC_PARAMETERS,
	/** Fourteen reference plates; any pair interpolates. */
	presets: HISTORIC_PRESETS,
	/** Interpolates two coordinate sets; `t` is clamped to [0, 1]. */
	lerp: lerpHistoric,
	/** Throws `RangeError` for unknown keys or out-of-range values. */
	validate: validateHistoric,
	/** Reads complete coordinates from Envelope params. */
	extract: extractHistoric,
	resolve,
	build
});
