/** Interior floor slabs visible through LOD 0 clear glazing. */

import { edgeNormal } from '../../envelope/ring-mitre.ts';
import { sampleProfileRing } from '../../envelope/volume-profile.ts';
import type { Vec2 } from '../../ports.ts';
import { insetSlab } from './industrial-inset.ts';
import type { IndustrialMeshWriter, IndustrialVertex } from './industrial-mesh.ts';
import { emitDeck, UP } from './industrial-roof.ts';
import { opposite, SurfaceMeta } from './industrial-surfaces.ts';
import type { BuildingLattice, TierLattice } from './industrial-topology.ts';

const FLOOR_DEPTH = 0.14;
const FLOOR_INSET = 0.22;

/** Emits storey floor slabs inside the wall shell. */
export function emitInteriorFloors(mesh: IndustrialMeshWriter, lattice: BuildingLattice): void {
	for (const tier of lattice.tiers) {
		const { storeys } = tier;
		for (let i = 0; i < storeys.length - 1; i++) {
			const depth = Math.min(FLOOR_DEPTH, (storeys[i + 1] - storeys[i]) * 0.08);
			const top = i === 0 ? storeys[i] + depth : storeys[i];
			const bottom = i === 0 ? storeys[i] : top - Math.min(depth, (top - storeys[i - 1]) * 0.08);
			emitSlab(mesh, tier, bottom, top);
		}
	}
}

function emitSlab(
	mesh: IndustrialMeshWriter,
	tier: TierLattice,
	bottom: number,
	top: number
): void {
	const lower = insetSlab(sampleProfileRing(tier.profile, bottom), FLOOR_INSET);
	const upper = insetSlab(sampleProfileRing(tier.profile, top), FLOOR_INSET);
	emitDeck(mesh, [upper], top, UP, SurfaceMeta.interior);
	emitDeck(mesh, [lower], bottom, opposite(UP), SurfaceMeta.interior);
	for (let i = 0; i < upper.length; i++) {
		const next = (i + 1) % upper.length;
		const [x, z] = edgeNormal(upper, i, tier.reference);
		mesh.quad(
			[
				floorVertex(lower[i], bottom),
				floorVertex(lower[next], bottom),
				floorVertex(upper[next], top),
				floorVertex(upper[i], top)
			],
			[x, 0, z],
			SurfaceMeta.interior
		);
	}
}

function floorVertex([x, z]: Vec2, y: number): IndustrialVertex {
	return { position: [x, y, z], uv: [x, z] };
}
