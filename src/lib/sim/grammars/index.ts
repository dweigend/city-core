/** Facade grammar sets above `envelope/` (A1): one contract, each resolves Envelope inputs. */

import { brutalist } from './brutalist/index.ts';
import { eco } from './eco/index.ts';
import { historic } from './historic/index.ts';
import { industrial } from './industrial/index.ts';
import { recipes } from './recipes/index.ts';
import { spectrum } from './spectrum/index.ts';
import { tube } from './tube/index.ts';

export type {
	BrutalistFinish,
	BrutalistGlass,
	BrutalistParams,
	BrutalistPattern,
	BrutalistPresetName,
	BrutalistSystem
} from './brutalist/index.ts';
export type {
	EcoBase,
	EcoCrown,
	EcoFamily,
	EcoField,
	EcoFinish,
	EcoParams,
	EcoPattern,
	EcoPresetName,
	EcoSystem
} from './eco/index.ts';
export * from './facade/index.ts';
export type { HistoricParams, HistoricPresetName } from './historic/index.ts';
export type { IndustrialParams, IndustrialPresetName } from './industrial/index.ts';
export type * from './recipes/index.ts';
export type { SpectrumParams, SpectrumPlan, SpectrumPresetName } from './spectrum/index.ts';
export type { TubePalette, TubeParams, TubePlan, TubePresetName } from './tube/index.ts';

/**
 * Curated namespace of facade grammars, e.g. `grammars.historic.resolve('haussmann-boulevard')`.
 * All satisfy `GrammarDefinition`. `recipes` and `spectrum` resolve to Envelope rules; `historic`,
 * `industrial`, `brutalist`, `eco` and `tube` mesh the Envelope themselves.
 */
export const grammars = Object.freeze({
	recipes,
	spectrum,
	historic,
	industrial,
	brutalist,
	eco,
	tube
});
