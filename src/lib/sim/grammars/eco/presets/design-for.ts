/** Completes the curated designs of one system with the grammar defaults. */

import { ECO_DEFAULTS, type EcoParams, type EcoSystem } from '../eco-params.ts';

/** Returns a function that completes partial designs of `system` with `ECO_DEFAULTS`. */
export function designFor(
	system: EcoSystem
): (patch: Partial<Omit<EcoParams, 'system'>>) => Readonly<EcoParams> {
	return (patch) => ({ ...ECO_DEFAULTS, ...patch, system });
}
