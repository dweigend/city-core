/** Registry of the eco structure systems; it stays empty until their builders are transferred. */

import type { EcoBuilders } from '../core/eco-layout.ts';

/** Systems without an entry use the neutral shell. */
export const STRUCTURE_BUILDERS: EcoBuilders = Object.freeze({});
