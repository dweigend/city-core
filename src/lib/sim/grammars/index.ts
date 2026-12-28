/** Facade grammar sets above `envelope/` (A1): one contract, each resolves Envelope inputs. */

import { brutalist } from './brutalist/index.ts';
import { eco } from './eco/index.ts';
import { historic } from './historic/index.ts';
import { industrial } from './industrial/index.ts';
import { recipes } from './recipes/index.ts';
import { spectrum } from './spectrum/index.ts';

export type {
	BrutalistFinish,
	BrutalistGlass,
	BrutalistParams,
	BrutalistPattern,
	BrutalistPresetName,
	BrutalistSystem
} from './brutalist/index.ts';
export {
	ECO_FAMILIES,
	ECO_SYSTEM_PATTERNS,
	type EcoBase,
	type EcoCrown,
	type EcoFamily,
	type EcoField,
	type EcoFinish,
	type EcoParams,
	type EcoPattern,
	type EcoPresetName,
	type EcoSystem,
	type EcoTopology
} from './eco/index.ts';
export * from './facade/index.ts';
export type { HistoricParams, HistoricPresetName } from './historic/index.ts';
export type { IndustrialParams, IndustrialPresetName } from './industrial/index.ts';
export type * from './recipes/index.ts';
export type { SpectrumParams, SpectrumPlan, SpectrumPresetName } from './spectrum/index.ts';

/**
 * Curated namespace of facade grammars, e.g. `grammars.historic.resolve('haussmann-boulevard')`.
 * All satisfy `GrammarDefinition`. `recipes` and `spectrum` resolve to Envelope rules; `historic`,
 * `industrial`, `brutalist` and `eco` mesh the Envelope themselves.
 */
export const grammars = Object.freeze({ recipes, spectrum, historic, industrial, brutalist, eco });
