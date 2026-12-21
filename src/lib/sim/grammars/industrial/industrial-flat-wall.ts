/** Uncut walls: blank party walls and distant LOD 2 panels with procedural windows. */

import { edgeNormal } from '../../envelope/ring-mitre.ts';
import type { ProfileStation } from '../../envelope/volume-profile.ts';
import type { Vec2, Vec3 } from '../../ports.ts';
import { MaterialRole as Role } from '../facade/facade-types.ts';
import { wallUv } from './industrial-courses.ts';
import type { IndustrialMeta, IndustrialVertex } from './industrial-mesh.ts';
import { entranceEdge } from './industrial-opening-rules.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { distantRise } from './industrial-roof.ts';
import {
	type HullStreams,
	INDUSTRIAL_WALL,
	INDUSTRIAL_WALL_CODES,
	INDUSTRIAL_WALL_STOREYS,
	SurfaceMeta
} from './industrial-surfaces.ts';
import { edgeWidth, type TierLattice } from './industrial-topology.ts';

/** Largest bay count whose packed wall code survives 32-bit interpolation. */
const MAX_CODED_BAYS = 254;

/**
 * Emits one wall without storey subdivisions. Curved walls keep every fold. Distant panels carry
 * bay and storey coordinates as UVs, counted from the wall's centerline and base.
 */
export function emitFlatWall(
	streams: HullStreams,
	tier: TierLattice,
	edge: number,
	bays: number,
	params: IndustrialParams
): void {
	const party = tier.edgeRoles[edge] === 'party';
	const [x, z] = edgeNormal(tier.reference, edge);
	const inward: Vec3 = [-x, 0, -z];
	const meta = party ? SurfaceMeta.wall : distantMeta(streams, tier, edge, bays, params);
	const next = (edge + 1) % tier.reference.length;
	const cell = (u: number, y: number): Vec2 => [(u - 0.5) * bays, storeyAt(tier, y)];
	const vertex = ({ y, ring }: ProfileStation, u: 0 | 1): IndustrialVertex => {
		const [px, pz] = ring[u ? next : edge];
		return { position: [px, y, pz], uv: party ? wallUv(tier, edge, u, y) : cell(u, y) };
	};
	const stations = wallStations(streams, tier);
	for (let i = 1; i < stations.length; i++) {
		const [lower, upper] = [stations[i - 1], stations[i]];
		const panel = [vertex(lower, 0), vertex(lower, 1), vertex(upper, 1), vertex(upper, 0)] as const;
		streams.opaque.quad(panel, [x, 0, z], meta);
		if (streams.interior) streams.opaque.quad(panel, inward, SurfaceMeta.interior);
	}
}

/** Profile stations, extended at LOD 2 by the parapet that nearer levels model as members. */
function wallStations({ lod, cover }: HullStreams, tier: TierLattice): readonly ProfileStation[] {
	const { profile, volume, reference } = tier;
	const { bottomY, topY } = volume;
	const rise = lod === 2 && cover ? distantRise(tier, cover) : 0;
	if (profile.length === 1) {
		return [
			{ y: bottomY, ring: reference },
			{ y: topY + rise, ring: reference }
		];
	}
	return rise ? [...profile, { y: topY + rise, ring: profile[profile.length - 1].ring }] : profile;
}

/** Storey coordinate at an elevation: whole numbers on storey lines, continued above the deck. */
function storeyAt({ storeys, volume }: TierLattice, y: number): number {
	const count = storeys.length - 1;
	if (y >= volume.topY) return count + (y - volume.topY) / storeyPitch(storeys);
	const upper = storeys.findIndex((level) => level > y);
	if (upper < 1) return 0;
	return upper - 1 + (y - storeys[upper - 1]) / (storeys[upper] - storeys[upper - 1]);
}

function storeyPitch(storeys: readonly number[]): number {
	return (storeys[storeys.length - 1] - storeys[0]) / (storeys.length - 1);
}

function distantMeta(
	{ cover }: HullStreams,
	tier: TierLattice,
	edge: number,
	bays: number,
	params: IndustrialParams
): IndustrialMeta {
	const { storeys, volume, reference } = tier;
	const plinth = params.zoning === 'plinth-gate' && volume.tierIndex === 0;
	let code: number = plinth ? INDUSTRIAL_WALL.plinth : INDUSTRIAL_WALL.body;
	if (entranceEdge(tier, params) === edge) code = INDUSTRIAL_WALL.gate;
	if (!cover) code = INDUSTRIAL_WALL.crown;
	// Clamping keeps the parity of the count, which places the central bays.
	const coded = bays > MAX_CODED_BAYS ? MAX_CODED_BAYS - (bays % 2) : bays;
	const cells = storeys.length - 1 + coded * INDUSTRIAL_WALL_STOREYS;
	const bay = edgeWidth(reference, edge) / bays;
	return [Role.distant, bay, storeyPitch(storeys), code + cells * INDUSTRIAL_WALL_CODES];
}
