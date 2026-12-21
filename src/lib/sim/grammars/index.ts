/** Facade grammar sets above `envelope/` (A1): each resolves Envelope inputs and builds meshes. */

import type { FacadeGrammar } from './facade/index.ts';
import { historic } from './historic/index.ts';
import { industrial } from './industrial/index.ts';
import { recipes } from './recipes/index.ts';
import { spectrum } from './spectrum/index.ts';

export * from './facade/index.ts';
export type { HistoricNumberKey, HistoricParams, HistoricPresetName } from './historic/index.ts';
export type { IndustrialParams, IndustrialPresetName } from './industrial/index.ts';
export type * from './recipes/index.ts';
export type { SpectrumParams, SpectrumPlan, SpectrumPresetName } from './spectrum/index.ts';

/** Grammars that mesh a whole Envelope, keyed by the name stored in `Envelope.facade`. */
const meshed = { historic, industrial } satisfies Readonly<Record<string, FacadeGrammar>>;

/**
 * Curated namespace of facade grammars, e.g. `grammars.historic.resolve('haussmann-boulevard')`.
 * `recipes` and `spectrum` resolve to Envelope rules; the others mesh the Envelope themselves.
 */
export const grammars = Object.freeze({ recipes, spectrum, ...meshed });
