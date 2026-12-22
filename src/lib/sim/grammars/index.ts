/** Facade grammar sets above `envelope/` (A1): one contract, each resolves Envelope inputs. */

import { historic } from './historic/index.ts';
import { industrial } from './industrial/index.ts';
import { recipes } from './recipes/index.ts';
import { spectrum } from './spectrum/index.ts';

export * from './facade/index.ts';
export type { HistoricParams, HistoricPresetName } from './historic/index.ts';
export type { IndustrialParams, IndustrialPresetName } from './industrial/index.ts';
export type * from './recipes/index.ts';
export type { SpectrumParams, SpectrumPlan, SpectrumPresetName } from './spectrum/index.ts';

/**
 * Curated namespace of facade grammars, e.g. `grammars.historic.resolve('haussmann-boulevard')`.
 * All satisfy `GrammarDefinition`. `recipes` and `spectrum` resolve to Envelope rules; `historic`
 * and `industrial` mesh the Envelope themselves.
 */
export const grammars = Object.freeze({ recipes, spectrum, historic, industrial });
