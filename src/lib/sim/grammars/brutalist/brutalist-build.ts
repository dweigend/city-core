/** Dispatches supported architectural systems and finishes their budgeted facade streams. */
import type { Envelope } from '../../envelope/envelope.ts';
import type { FacadeLod, FacadeMesh } from '../facade/facade-types.ts';
import type { BrutalistParams } from './brutalist-params.ts';
import { buildContinua } from './continua.ts';
import { buildDrum } from './drum.ts';
import { drumFrame } from './drum-shell.ts';
import { buildHypar } from './hypar.ts';
import { buildMonolith } from './monolith.ts';
import { buildOverhang } from './overhang.ts';
import { buildPleat } from './pleat.ts';

/** Builds one closed concrete facade at its requested detail. */
export function buildBrutalist(
	envelope: Envelope,
	design: BrutalistParams,
	lod: FacadeLod
): FacadeMesh {
	if (design.system === 'isostatic')
		throw new RangeError("Brutalist system 'isostatic' is unavailable");
	const drum = drumFrame(envelope);
	if (design.system === 'continua') return buildContinua(envelope, design, lod, drum);
	if (drum) return buildDrum(envelope, drum, design, lod);
	switch (design.system) {
		case 'monolith':
			return buildMonolith(envelope, design, lod);
		case 'pleat':
			return buildPleat(envelope, design, lod);
		case 'hypar':
			return buildHypar(envelope, design, lod);
		case 'overhang':
			return buildOverhang(envelope, design, lod);
	}
}
