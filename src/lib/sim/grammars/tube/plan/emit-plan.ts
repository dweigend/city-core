/** Stage 5, emission: turns a solved plan into governed parts and writes both mesh streams. */

import type { FacadeLod, FacadeMesh, FacadeStats } from '../../facade/facade-types.ts';
import { TubeMeshWriter } from '../core/tube-mesh-writer.ts';
import { roofParts } from './emit-roof.ts';
import { serviceParts } from './emit-services.ts';
import { skinParts } from './emit-skin.ts';
import { structureParts } from './emit-structure.ts';
import { governParts, type TubePart } from './part-budget.ts';
import type { TierPlan, TubePlan } from './tube-plan.ts';

/** Emits one LOD of a plan within its triangle budget. */
export function emitTube(plan: TubePlan, lod: FacadeLod): FacadeMesh {
	const [opaque, glass] = [new TubeMeshWriter(), new TubeMeshWriter(2048)];
	const compose = (isCoarse: boolean) => plan.tiers.flatMap((tier) => partsOf(tier, isCoarse));
	for (const { part, detail } of governParts(compose, lod)) part.draw({ opaque, glass, detail });
	const streams = { opaque: opaque.finish(), glass: glass.finish() };
	const vertices = streams.opaque.vertexCount + streams.glass.vertexCount;
	const triangles = streams.opaque.triangleCount + streams.glass.triangleCount;
	return { ...streams, stats: { ...countPlan(plan), vertices, triangles } };
}

function partsOf(plan: TierPlan, isCoarse: boolean): TubePart[] {
	const skin = skinParts(plan, isCoarse);
	return [...skin, ...structureParts(plan), ...serviceParts(plan), ...roofParts(plan)];
}

/** Counts of the plan, which do not depend on the LOD. */
function countPlan({ tiers }: TubePlan): Omit<FacadeStats, 'vertices' | 'triangles'> {
	const programs = tiers.map(({ program }) => program);
	return {
		walls: tiers.reduce((sum, { tier }) => sum + tier.dressed.length, 0),
		bays: programs.flatMap(({ charts }) => charts).reduce((sum, { bays }) => sum + bays, 0),
		floors: tiers.reduce((sum, { tier }) => sum + tier.storeys.length, 0),
		openings: programs
			.flatMap(({ clusters }) => clusters)
			.reduce((sum, { cells }) => sum + cells.length, 0)
	};
}
