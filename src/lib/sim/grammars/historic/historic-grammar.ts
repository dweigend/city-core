/** Public `grammars.historic` namespace: continuous historicist facades from Gründerzeit to revival. */

import { schemaGeometryKey } from '../facade/facade-geometry-key.ts';
import { facadeBuilder, resolveFacade } from '../facade/facade-schema.ts';
import { type FacadeGrammar, type FacadePlan, MaterialRole } from '../facade/facade-types.ts';
import { samplePresetBlend } from '../facade/preset-sample.ts';
import { buildHistoric } from './historic-build.ts';
import type { HistoricParams } from './historic-params.ts';
import { HISTORIC_PRESETS, type HistoricPresetName } from './historic-presets.ts';
import { HISTORIC_SCHEMA, historicCoordinates } from './historic-schema.ts';

/** Distant cells take the finishes of the near roles, so `distant` is no surface of its own. */
const SURFACE_ROLES = Object.keys(MaterialRole).filter((role) => role !== 'distant');

/** Continuous historicist facade grammar (Gründerzeit, Beaux-Arts, revival styles). */
export const historic = Object.freeze({
	...HISTORIC_SCHEMA,
	/** Fourteen reference plates; any pair interpolates. */
	presets: HISTORIC_PRESETS,
	...historicCoordinates,
	/** Blends two reference plates picked by an unsigned 32-bit integer. */
	sample,
	/** Resolves a preset name, or a patch merged over `defaults`, into Envelope inputs. */
	resolve: (input: HistoricPresetName | Partial<HistoricParams> = {}): FacadePlan =>
		resolveFacade<HistoricParams, HistoricPresetName>(HISTORIC_SCHEMA, HISTORIC_PRESETS, input),
	/** Builds the opaque and glass streams of an Envelope; party edges stay blank. */
	build: facadeBuilder<HistoricParams>(
		'historic',
		historicCoordinates,
		buildHistoric,
		SURFACE_ROLES
	),
	/** Every parameter except `warmth` shapes the streams. */
	geometryKey: schemaGeometryKey<HistoricParams>(HISTORIC_SCHEMA, historicCoordinates.extract),
	/** Surrounds stand out from the wall and the cornice from its top. */
	projection: () => ({ wall: 0.1, ledge: 0.24, footing: 0 })
}) satisfies FacadeGrammar<HistoricParams, HistoricPresetName>;

function sample(roll: number): HistoricParams {
	return samplePresetBlend<HistoricParams>(historic, roll);
}
