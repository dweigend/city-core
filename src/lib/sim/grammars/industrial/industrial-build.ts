/** Assembles the headless industrial hull, glazing, interior and baked components. */

import type { Envelope } from '../../envelope/envelope.ts';
import type {
	FacadeLod,
	FacadeMesh,
	FacadeMeshBuffers,
	FacadeStats
} from '../facade/facade-types.ts';
import { emitOpeningDetail } from './industrial-appendages.ts';
import { emitCatwalk } from './industrial-catwalk.ts';
import { emitCrownCap, planCrown } from './industrial-crown.ts';
import { detailTier } from './industrial-detail.ts';
import { emitHortonLegs } from './industrial-horton-legs.ts';
import { emitHull } from './industrial-hull.ts';
import { emitInteriorFloors } from './industrial-interior.ts';
import { IndustrialMembers } from './industrial-members.ts';
import { IndustrialMeshWriter } from './industrial-mesh.ts';
import { SurfaceOccupancy } from './industrial-occupancy.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { emitPipes } from './industrial-pipes.ts';
import { emitRoof } from './industrial-roof.ts';
import { INDUSTRIAL_SCHEMA } from './industrial-schema.ts';
import { type PartyClearance, partyClearance } from './industrial-sections.ts';
import { emitShaft } from './industrial-shafts.ts';
import { emitStructure } from './industrial-structure.ts';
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

// The complete lab cycle of four prototypes × six designs × three LODs occupies 37.8 MiB.
// Only the live volume retains its meshes. The global LRU holds weak eviction handles.
const MAX_REUSE_BYTES = 48 * 1024 * 1024;
const MAX_VARIANTS = 128;
const geometryKeys = (
	Object.keys(INDUSTRIAL_SCHEMA.parameters) as (keyof IndustrialParams)[]
).filter((key) => key !== 'detailLevel' && INDUSTRIAL_SCHEMA.parameters[key].cadence !== 'uniform');

interface Eviction {
	readonly owner: WeakRef<Variants>;
	readonly key: string;
	readonly bytes: number;
}

type Variants = Map<string, { readonly mesh: FacadeMesh; readonly handle: Eviction }>;
const variantsByVolume = new WeakMap<Envelope['volume'], Variants>();
const recent = new Set<Eviction>();
let retainedBytes = 0;

/** Names one LOD by its detail tier instead of `detailLevel`, so a dragged slider reuses its mesh. */
export function industrialGeometryKey(params: IndustrialParams, lod: FacadeLod): string {
	return [detailTier(params.detailLevel, lod), ...geometryKeys.map((key) => params[key])].join('/');
}

/** Builds the Envelope facade in world meters using the supplied authored coordinates. */
export function buildIndustrial(
	envelope: Envelope,
	params: IndustrialParams,
	lod: FacadeLod
): FacadeMesh {
	const { volume, floorHeight, datum } = envelope;
	let variants = variantsByVolume.get(volume);
	if (!variants) {
		variants = new Map();
		variantsByVolume.set(volume, variants);
	}
	const key = `${lod}/${floorHeight}/${datum}/${industrialGeometryKey(params, lod)}`;
	const previous = variants.get(key);
	if (previous) {
		recent.delete(previous.handle);
		recent.add(previous.handle);
		return copyFacade(previous.mesh);
	}
	const mesh = assemble(envelope, params, lod);
	remember(variants, key, mesh);
	return mesh;
}

function assemble(envelope: Envelope, params: IndustrialParams, lod: FacadeLod): FacadeMesh {
	const streams = {
		lod,
		detail: detailTier(params.detailLevel, lod),
		opaque: new IndustrialMeshWriter(lod === 2 ? 128 : 2048),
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
	const contexts = lattice.tiers.map((tier) => {
		const allowed = partyClearance(tier, parentClearance);
		const members = new IndustrialMembers(streams.opaque, streams, allowed);
		return { tier, occupancy, members };
	});
	const ascending = [...contexts].sort((a, b) => a.tier.volume.topY - b.tier.volume.topY);
	const base = contexts.reduce((lowest, part) =>
		part.tier.volume.bottomY < lowest.tier.volume.bottomY ? part : lowest
	);
	emitShaft(base, params, ascending[ascending.length - 1].tier.volume.topY);
	const hull = parentClearance ? streams : { ...streams, cover };
	const counts = emitHull(hull, lattice, params, occupancy, (course, opening) => {
		emitOpeningDetail(contexts[course.tier.volume.tierIndex] ?? base, course, opening, params);
	});
	for (const context of contexts) {
		emitStructure(context, params);
		emitHortonLegs(context);
		emitRoof(streams.opaque, context.members, context.tier, cover, !parentClearance);
	}
	const catwalk = emitCatwalk(base, params);
	emitTruss(ascending, params, catwalk);
	emitPipes(base, params);
	if (streams.interior) emitInteriorFloors(streams.opaque, lattice);
	return counts;
}

function remember(owner: Variants, key: string, mesh: FacadeMesh): void {
	const components = mesh.stats.vertices * 12 + mesh.stats.triangles * 3;
	const bytes = components * Float32Array.BYTES_PER_ELEMENT;
	if (bytes > MAX_REUSE_BYTES || !bytes) return;
	const handle = { owner: new WeakRef(owner), key, bytes };
	owner.set(key, { mesh: copyFacade(mesh), handle });
	recent.add(handle);
	retainedBytes += bytes;
	for (const oldest of recent) {
		if (retainedBytes <= MAX_REUSE_BYTES && recent.size <= MAX_VARIANTS) break;
		recent.delete(oldest);
		oldest.owner.deref()?.delete(oldest.key);
		retainedBytes -= oldest.bytes;
	}
}

// FacadeMesh exposes mutable typed arrays. Keep tight private snapshots isolated from callers.
function copyFacade({ opaque, glass, stats }: FacadeMesh): FacadeMesh {
	return { opaque: copyStream(opaque), glass: copyStream(glass), stats: { ...stats } };
}

function copyStream(stream: FacadeMeshBuffers): FacadeMeshBuffers {
	return {
		positions: stream.positions.slice(),
		normals: stream.normals.slice(),
		uvs: stream.uvs.slice(),
		matMeta: stream.matMeta.slice(),
		indices: stream.indices.slice(),
		vertexCount: stream.vertexCount,
		triangleCount: stream.triangleCount
	};
}
