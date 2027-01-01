/** Geometry keys: name the inputs behind one LOD, so equal keys never rebuild a mesh (A8). */

import type { EnvelopeAttributes } from '../../envelope/envelope-scope.ts';
import type { EnvelopeSeamOptions } from '../../envelope/envelope-seams.ts';
import { buildLod, type GrammarSchema } from './facade-schema.ts';
import type { FacadeGrammar, FacadeLod } from './facade-types.ts';

/** What a key needs of a mesh grammar. */
type KeyedGrammar = Pick<FacadeGrammar, 'geometryKey' | 'seedCadence'>;

/**
 * Binds a reader that joins every `layout` and `geometry` value in schema order.
 *
 * @param omitted - Structural parameters that the grammar keys in its own way.
 */
export function structureKey<Params extends object>(
	{ parameters }: GrammarSchema<Params>,
	omitted: readonly (keyof Params)[] = []
): (params: Readonly<Params>) => string {
	const keys = (Object.keys(parameters) as Extract<keyof Params, string>[]).filter(
		(key) => parameters[key].cadence !== 'uniform' && !omitted.includes(key)
	);
	return (params) => keys.map((key) => params[key]).join('/');
}

/** Binds the default `geometryKey` of a mesh grammar: the LOD and every non-uniform parameter. */
export function schemaGeometryKey<Params extends object>(
	schema: GrammarSchema<Params>,
	extract: (attrs: EnvelopeAttributes) => Params
): FacadeGrammar['geometryKey'] {
	const structureOf = structureKey(schema);
	return (attrs, lod) => `${buildLod(schema.name, { lod })}/${structureOf(extract(attrs))}`;
}

/**
 * Identifies the seed, params and joints behind one LOD; streams with an equal key need no rebuild.
 *
 * @param seams - Joints of the Envelope. Callers that compare `Envelope.roots` may omit them,
 * because a new role replaces the roots.
 */
export function facadeGeometryKey(
	grammar: KeyedGrammar,
	seed: number,
	params: EnvelopeAttributes,
	lod: FacadeLod,
	{ capRole = 'open', baseRole = 'open' }: EnvelopeSeamOptions = {}
): string {
	const isOpen = capRole === 'open' && baseRole === 'open';
	const seams = isOpen ? '' : `/${capRole}/${baseRole}`;
	const key = `${grammar.geometryKey(params, lod)}${seams}`;
	return grammar.seedCadence === 'uniform' ? key : `${seed}/${key}`;
}
