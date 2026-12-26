/** Dispatches supported architectural systems and finishes their budgeted facade streams. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { FacadeLod, FacadeMesh } from '../facade/facade-types.ts';
import type { BrutalistParams } from './brutalist-params.ts';
import { buildHypar } from './hypar.ts';
import { buildMonolith } from './monolith.ts';
import { buildPleat } from './pleat.ts';

/** Builds one closed concrete facade at its requested detail. */
export function buildBrutalist(
	envelope: Envelope,
	design: BrutalistParams,
	lod: FacadeLod
): FacadeMesh {
	switch (design.system) {
		case 'monolith':
			return buildMonolith(envelope, design, lod);
		case 'pleat':
			return buildPleat(envelope, design, lod);
		case 'hypar':
			return buildHypar(envelope, design, lod);
		default:
			throw new RangeError(`Brutalist system '${design.system}' is unavailable in M4a`);
	}
}
