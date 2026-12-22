/** Assembles the headless industrial hull, glazing, interior and baked components. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { FacadeLod, FacadeMesh, FacadeMeshBuffers } from '../facade/facade-types.ts';
import { emitCatwalk, emitHortonLegs } from './industrial-appendages.ts';
import { emitCrownCap, planCrown } from './industrial-crown.ts';
import { emitHull } from './industrial-hull.ts';
import { detailTier } from './industrial-members.ts';
import { IndustrialMeshWriter } from './industrial-mesh.ts';
import { COMPONENTS_OFF, type IndustrialParams } from './industrial-params.ts';
import { emitPipes } from './industrial-pipes.ts';
import { emitInteriorFloors, emitRoof } from './industrial-roof.ts';
import { INDUSTRIAL_SCHEMA } from './industrial-schema.ts';
import type { PartyClearance } from './industrial-sections.ts';
import { emitShaft } from './industrial-shafts.ts';
import { emitStructure } from './industrial-structure.ts';
import { type BuildContext, TierSite } from './industrial-tier-site.ts';
import { remember, type TierLattice } from './industrial-topology.ts';
import { emitTruss } from './industrial-truss.ts';

/** Design of a crown, apart from its appearance. */
const CROWN_DESIGN = {
	...COMPONENTS_OFF,
	structure: 'steel-grid',
	openings: 'curtain-ribbon',
	zoning: 'uniform',
	bayWidth: 2.2
} as const;

// The complete lab cycle of four prototypes × six designs × three LODs occupies 37.8 MiB.
// Only the live volume retains its meshes. The global LRU holds weak eviction handles.
const MAX_REUSE_BYTES = 48 * 1024 * 1024;
const MAX_VARIANTS = 128;
/** Opaque vertices reserved per LOD. */
const OPAQUE_VERTICES = [2048, 2048, 128] as const;
const { parameters } = INDUSTRIAL_SCHEMA;
const geometryKeys = (Object.keys(parameters) as (keyof IndustrialParams)[]).filter(
	(key) => key !== 'detailLevel' && parameters[key].cadence !== 'uniform'
);

interface Eviction {
	readonly owner: WeakRef<Variants>;
	readonly key: string;
	readonly bytes: number;
}

type Variants = Map<string, { readonly mesh: FacadeMesh; readonly handle: Eviction }>;
const variantsByVolume = new WeakMap<Envelope['volume'], Variants>();
const recent = new Set<Eviction>();
let retainedBytes = 0;

/** Names an LOD by its detail tier, not `detailLevel`, so a dragged slider reuses its mesh. */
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
	const variants = remember(variantsByVolume, volume, (): Variants => new Map());
	const key = `${lod}/${floorHeight}/${datum}/${industrialGeometryKey(params, lod)}`;
	const previous = variants.get(key);
	if (previous) {
		recent.delete(previous.handle);
		recent.add(previous.handle);
		return copyFacade(previous.mesh);
	}
	const mesh = assemble(envelope, params, lod);
	retain(variants, key, mesh);
	return mesh;
}

function assemble(envelope: Envelope, params: IndustrialParams, lod: FacadeLod): FacadeMesh {
	const opaque = new IndustrialMeshWriter(OPAQUE_VERTICES[lod]);
	const glass = new IndustrialMeshWriter();
	const interior = lod === 0 && params.glass !== 'parallax';
	const context = { lod, detail: detailTier(params.detailLevel, lod), opaque, glass, interior };
	const { tiers, drum, apex, clearance } = planCrown(envelope, params, lod);
	const cover = drum ? [...tiers, drum] : tiers;
	const counts = emitBuilding({ ...context, params, cover }, tiers);
	if (drum) {
		const design = { ...params, ...CROWN_DESIGN };
		const crown = emitBuilding({ ...context, params: design }, [drum], clearance);
		for (const key of ['walls', 'bays', 'floors', 'openings'] as const) counts[key] += crown[key];
		if (apex !== undefined) emitCrownCap(opaque, drum, apex);
	}
	const mesh = { opaque: opaque.finish(), glass: glass.finish() };
	const vertices = mesh.opaque.vertexCount + mesh.glass.vertexCount;
	const triangles = mesh.opaque.triangleCount + mesh.glass.triangleCount;
	return { ...mesh, stats: { ...counts, vertices, triangles } };
}

/** Emits shafts first, because their bridges decide where the hull opens into doors. */
function emitBuilding(build: BuildContext, tiers: readonly TierLattice[], parent?: PartyClearance) {
	const sites = tiers.map((tier) => new TierSite(tier, build, parent));
	const ascending = [...sites].sort((a, b) => a.tier.volume.topY - b.tier.volume.topY);
	const [base] = [...sites].sort((a, b) => a.tier.volume.bottomY - b.tier.volume.bottomY);
	emitShaft(base, ascending[ascending.length - 1].tier.volume.topY);
	const counts = emitHull(sites);
	for (const site of sites) {
		emitStructure(site);
		emitHortonLegs(site);
		emitRoof(site);
	}
	const catwalk = emitCatwalk(base);
	emitTruss(ascending, catwalk);
	emitPipes(base);
	if (build.interior) for (const site of sites) emitInteriorFloors(site);
	return counts;
}

/** Keeps a private copy of a mesh and evicts the least recently used ones beyond the limits. */
function retain(owner: Variants, key: string, mesh: FacadeMesh): void {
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

/** Tight copy of a mesh, because callers may write to its typed arrays. */
function copyFacade({ opaque, glass, stats }: FacadeMesh): FacadeMesh {
	return { opaque: copyStream(opaque), glass: copyStream(glass), stats: { ...stats } };
}

function copyStream(stream: FacadeMeshBuffers): FacadeMeshBuffers {
	return {
		...stream,
		positions: stream.positions.slice(),
		normals: stream.normals.slice(),
		uvs: stream.uvs.slice(),
		matMeta: stream.matMeta.slice(),
		indices: stream.indices.slice()
	};
}
