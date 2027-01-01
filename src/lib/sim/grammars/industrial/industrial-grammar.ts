/** Public `grammars.industrial` namespace: factory facades meshed from the volume tiers. */

import type { EnvelopeAttributes } from '../../envelope/envelope-scope.ts';
import { facadeBuilder, resolveFacade } from '../facade/facade-schema.ts';
import type * as facade from '../facade/facade-types.ts';
import { buildIndustrial, industrialGeometryKey } from './industrial-build.ts';
import type { IndustrialParams } from './industrial-params.ts';
import * as presets from './industrial-presets.ts';
import { INDUSTRIAL_SCHEMA, industrialCoordinates } from './industrial-schema.ts';

type PresetName = presets.IndustrialPresetName;

/** Industrial facade grammar with discrete component modes. */
export const industrial = Object.freeze({
	...INDUSTRIAL_SCHEMA,
	/** Six curated designs. */
	presets: presets.INDUSTRIAL_PRESETS,
	/** The derived seed only drives shader detail (A8). */
	seedCadence: 'uniform' as const,
	/** Steps of `detailLevel` within one detail tier keep the built meshes. */
	geometryKey: (params: EnvelopeAttributes, lod: facade.FacadeLod) =>
		industrialGeometryKey(industrialCoordinates.extract(params), lod),
	/** `lerp` moves `bayWidth` and `detailLevel` and switches every menu at the midpoint. */
	...industrialCoordinates,
	/** Rolls a complete design from an unsigned 32-bit integer. */
	sample: presets.sampleIndustrial,
	/** Resolves a preset name, or a patch merged over `defaults`, into Envelope inputs. */
	resolve: (input: PresetName | Partial<IndustrialParams> = {}): facade.FacadePlan =>
		resolveFacade<IndustrialParams, PresetName>(
			INDUSTRIAL_SCHEMA,
			presets.INDUSTRIAL_PRESETS,
			input
		),
	/** Builds the opaque and glass streams of an Envelope; party edges stay blank. */
	build: facadeBuilder<IndustrialParams>('industrial', industrialCoordinates, buildIndustrial, [
		'accent',
		'plinth',
		'spandrel',
		'door'
	])
}) satisfies facade.FacadeGrammar<IndustrialParams, PresetName>;
