/** Facade grammar sets above `envelope/` (A1): each resolves Envelope inputs and builds meshes. */

import { historic } from './historic/index.ts';
import { industrial } from './industrial/index.ts';

export * from './facade/index.ts';
export type { HistoricNumberKey, HistoricParams, HistoricPresetName } from './historic/index.ts';

export type { IndustrialParams, IndustrialPresetName } from './industrial/index.ts';

/** Curated namespace of facade grammars, e.g. `grammars.historic.resolve('haussmann-boulevard')`. */
export const grammars = Object.freeze({ historic, industrial });
