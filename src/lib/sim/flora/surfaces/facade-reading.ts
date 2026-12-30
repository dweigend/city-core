/**
 * Reads what a facade grammar builds in front of walls and on roofs: glazed openings and covered
 * roof areas. Each result stays identical until the geometry of its Envelope changes (A8).
 */

import type { Envelope } from '../../envelope/envelope.ts';
import type { Scope } from '../../envelope/envelope-scope.ts';
import { type FacadeGrammar, grammars } from '../../grammars/index.ts';
import type { SurfaceRect, WallOpening } from '../contracts/surfaces.ts';
import { readMeshFacade } from './mesh-facade.ts';
import { readRuleOpenings } from './rule-openings.ts';

/** Geometry on one roof that rises above the planting deck. */
export interface RoofCover {
	/** Covered share of the plantable roof in [0, 1]. */
	readonly share: number;
	readonly rects: readonly SurfaceRect[];
}

/** Openings and roof covers of one Envelope, both by wall key of the root scope. */
export interface FacadeReading {
	readonly openings: ReadonlyMap<string, readonly WallOpening[]>;
	readonly roofs: ReadonlyMap<string, RoofCover>;
}

interface CachedReading {
	readonly roots: readonly Scope[];
	readonly key: unknown;
	readonly reading: FacadeReading;
}

const MESH_GRAMMARS: ReadonlyMap<string, FacadeGrammar> = new Map(
	Object.entries(grammars).flatMap(([name, grammar]) =>
		'build' in grammar ? [[name, grammar] as const] : []
	)
);
const readings = new WeakMap<Envelope, CachedReading>();

/** Reads an Envelope once per geometry state. */
export function readFacade(envelope: Envelope): FacadeReading {
	const grammar = MESH_GRAMMARS.get(envelope.facade ?? '');
	const key = grammar ? geometryKey(grammar, envelope) : envelope.scopes;
	const cached = readings.get(envelope);
	if (cached?.roots === envelope.roots && cached.key === key) return cached.reading;
	const reading = grammar
		? readMeshFacade(envelope, grammar)
		: { openings: readRuleOpenings(envelope), roofs: new Map() };
	readings.set(envelope, { roots: envelope.roots, key, reading });
	return reading;
}

/** Leaves live finishes out, so recoloring a facade never replans its plants. */
function geometryKey(grammar: FacadeGrammar, { facade, params, seed }: Envelope): string {
	const authored =
		grammar.geometryKey?.(params, 0) ??
		Object.entries(grammar.parameters)
			.filter(([, { cadence }]) => cadence !== 'uniform')
			.map(([name]) => params[name])
			.join('/');
	return `${facade}/${grammar.seedCadence === 'uniform' ? '' : seed}/${authored}`;
}
