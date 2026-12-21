/** Public industrial facade grammar for headless Envelope builds. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { FacadeBuildOptions, FacadeMesh, FacadePlan } from '../facade/facade-types.ts';
import { buildIndustrial } from './industrial-build.ts';
import {
	INDUSTRIAL_DEFAULTS,
	INDUSTRIAL_OPTIONS,
	INDUSTRIAL_RANGES,
	type IndustrialParams
} from './industrial-params.ts';
import {
	INDUSTRIAL_PRESETS,
	type IndustrialPresetName,
	sampleIndustrial
} from './industrial-presets.ts';
import {
	extractIndustrial,
	INDUSTRIAL_PARAMETERS,
	validateIndustrial
} from './industrial-schema.ts';

const NAME = 'industrial';

/** Industrial controls, presets, plan resolution and FrontSide facade output. */
export const industrial = Object.freeze({
	name: NAME,
	defaults: INDUSTRIAL_DEFAULTS,
	ranges: INDUSTRIAL_RANGES,
	options: INDUSTRIAL_OPTIONS,
	parameters: INDUSTRIAL_PARAMETERS,
	/** The derived seed only drives shader detail (A8). */
	seedCadence: 'uniform' as const,
	presets: INDUSTRIAL_PRESETS,
	sample: sampleIndustrial,
	validate: validateIndustrial,
	extract: extractIndustrial,
	resolve,
	build
});

/** Resolves a preset or coordinate patch into authored Envelope inputs. */
function resolve(input: IndustrialPresetName | Partial<IndustrialParams> = {}): FacadePlan {
	if (typeof input === 'string' && !Object.hasOwn(INDUSTRIAL_PRESETS, input)) {
		throw new RangeError(`Unknown industrial preset '${input}'`);
	}
	const patch = typeof input === 'string' ? INDUSTRIAL_PRESETS[input] : input;
	validateIndustrial(patch);
	return Object.freeze({
		facade: NAME,
		params: Object.freeze({ ...INDUSTRIAL_DEFAULTS, ...patch })
	});
}

/** Builds opaque and clear facade streams at the requested level of detail. */
function build(envelope: Envelope, options: FacadeBuildOptions = {}): FacadeMesh {
	const lod = options.lod ?? 0;
	if (lod !== 0 && lod !== 1 && lod !== 2) throw new RangeError('Industrial lod must be 0, 1 or 2');
	return buildIndustrial(envelope, extractIndustrial(options.params ?? envelope.params), lod);
}
