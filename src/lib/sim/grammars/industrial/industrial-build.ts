/** Assembles the headless industrial hull, glazing, interior and baked components. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { FacadeLod, FacadeMesh, FacadeStats } from '../facade/facade-types.ts';
import { emitCatwalk, emitOpeningDetail } from './industrial-appendages.ts';
import { emitCrownCap, planCrown } from './industrial-crown.ts';
import { emitHull } from './industrial-hull.ts';
import { emitInteriorFloors } from './industrial-interior.ts';
import { IndustrialMembers } from './industrial-members.ts';
import { IndustrialMeshWriter } from './industrial-mesh.ts';
import { SurfaceOccupancy } from './industrial-occupancy.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { emitPipes } from './industrial-pipes.ts';
import { emitRoof } from './industrial-roof.ts';
import { type PartyClearance, partyClearance } from './industrial-sections.ts';
import { emitShaft } from './industrial-shafts.ts';
import { emitHortonLegs, emitStructure } from './industrial-structure.ts';
import type { HullStreams } from './industrial-surfaces.ts';
import { type BuildingLattice, buildLattice } from './industrial-topology.ts';
import { emitTruss } from './industrial-truss.ts';

const CROWN_DETAILS = {
	structure: 'steel-grid',
	openings: 'curtain-ribbon',
	zoning: 'uniform',
	truss: 'off',
	pipes: 'off',
	shaft: 'off',
	catwalk: 'off',
	canopy: false,
	louvers: false,
	crown: 'off',
	bayWidth: 2.2
} as const;

/** Builds the Envelope facade in world meters using the supplied authored coordinates. */
export function buildIndustrial(
	envelope: Envelope,
	params: IndustrialParams,
	lod: FacadeLod
): FacadeMesh {
	const streams = {
		lod,
		opaque: new IndustrialMeshWriter(),
		glass: new IndustrialMeshWriter(),
		interior: lod === 0 && params.glass !== 'parallax'
	};
	const plan = planCrown(buildLattice(envelope, lod), params.crown, lod);
	const cover = plan.drum ? { tiers: [...plan.body.tiers, plan.drum] } : plan.body;
	const counts = emitBuilding(streams, plan.body, cover, params);
	if (plan.drum) {
		const child = { tiers: [plan.drum] };
		const crown = emitBuilding(
			streams,
			child,
			child,
			{ ...params, ...CROWN_DETAILS },
			plan.clearance
		);
		for (const key of ['walls', 'bays', 'floors', 'openings'] as const) counts[key] += crown[key];
		if (plan.apex !== undefined) emitCrownCap(streams.opaque, plan.drum, plan.apex);
	}
	const opaque = streams.opaque.finish();
	const glass = streams.glass.finish();
	const stats: FacadeStats = {
		...counts,
		vertices: opaque.vertexCount + glass.vertexCount,
		triangles: opaque.triangleCount + glass.triangleCount
	};
	return { opaque, glass, stats };
}

function emitBuilding(
	streams: HullStreams,
	lattice: BuildingLattice,
	cover: BuildingLattice,
	params: IndustrialParams,
	parentClearance?: PartyClearance
): ReturnType<typeof emitHull> {
	const occupancy = new SurfaceOccupancy(lattice);
	const contexts = lattice.tiers.map((tier) => ({
		tier,
		occupancy,
		members: new IndustrialMembers(
			streams.opaque,
			streams.lod,
			partyClearance(tier, parentClearance)
		)
	}));
	const base = contexts.reduce((lowest, part) =>
		part.tier.volume.bottomY < lowest.tier.volume.bottomY ? part : lowest
	);
	const roof = contexts.reduce((highest, part) =>
		part.tier.volume.topY > highest.tier.volume.topY ? part : highest
	);
	emitShaft(base, params, roof.tier.volume.topY);
	const counts = emitHull(streams, lattice, params, occupancy, (course, opening) => {
		emitOpeningDetail(
			contexts.find(({ tier }) => tier === course.tier) ?? base,
			course,
			opening,
			params
		);
	});
	for (const context of contexts) {
		emitStructure(context, params);
		emitHortonLegs(context);
		emitRoof(streams.opaque, context.members, context.tier, cover, !parentClearance);
	}
	const catwalk = emitCatwalk(base, params.catwalk);
	const overhead = params.truss === 'roof-truss' || params.truss === 'gantry';
	emitTruss(overhead ? roof : base, params.truss, catwalk);
	emitPipes(base, params.pipes);
	if (streams.interior) emitInteriorFloors(streams.opaque, lattice);
	occupancy.verifyInvariant();
	return counts;
}
