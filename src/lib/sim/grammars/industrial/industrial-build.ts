/** Assembles the headless industrial hull, glazing and interior output streams. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { FacadeLod, FacadeMesh } from '../facade/facade-types.ts';
import { emitHull } from './industrial-hull.ts';
import { emitInteriorFloors } from './industrial-interior.ts';
import { IndustrialMeshWriter } from './industrial-mesh.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { emitRoofs } from './industrial-roof.ts';
import { buildLattice } from './industrial-topology.ts';

/** Builds the Envelope facade in world meters using the supplied authored coordinates. */
export function buildIndustrial(
	envelope: Envelope,
	params: IndustrialParams,
	lod: FacadeLod
): FacadeMesh {
	const lattice = buildLattice(envelope);
	const streams = {
		lod,
		opaque: new IndustrialMeshWriter(),
		glass: new IndustrialMeshWriter(),
		interior: lod === 0 && params.glass !== 'parallax'
	};
	const counts = emitHull(streams, lattice, params, lod);
	emitRoofs(streams.opaque, lattice);
	if (streams.interior) emitInteriorFloors(streams.opaque, lattice);
	const opaque = streams.opaque.finish();
	const glass = streams.glass.finish();
	return {
		opaque,
		glass,
		stats: {
			...counts,
			vertices: opaque.vertexCount + glass.vertexCount,
			triangles: opaque.triangleCount + glass.triangleCount
		}
	};
}
