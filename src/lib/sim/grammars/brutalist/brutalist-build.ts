/** Dispatches every tier to its architectural system and merges the budgeted facade streams. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { FacadeLod, FacadeMesh, FacadeMeshBuffers } from '../facade/facade-types.ts';
import type { BrutalistParams } from './brutalist-params.ts';
import { buildProfile } from './brutalist-profile.ts';
import { type BrutalistTier, planTiers, type TierDesign, type TierPlan } from './brutalist-tier.ts';
import { BRUTALIST_LIMITS, type MeshLimits } from './brutalist-writer.ts';
import { buildContinua } from './continua.ts';
import { buildDrum } from './drum.ts';
import { drumFrame } from './drum-shell.ts';
import { buildHypar } from './hypar.ts';
import { buildIsostatic } from './isostatic.ts';
import { buildMonolith } from './monolith.ts';
import { buildOverhang } from './overhang.ts';
import { buildPleat } from './pleat.ts';
import { buildAcoustic } from './systems/acoustic.ts';
import { buildCarved } from './systems/carved.ts';
import { buildFoam, buildQuasicrystal, buildTrabecular } from './systems/cell-systems.ts';
import { buildCobogo } from './systems/cobogo.ts';
import { buildFabric } from './systems/fabric.ts';
import { buildMetabolist } from './systems/metabolist.ts';
import { buildOrigami } from './systems/origami.ts';
import { buildOrigamiDrum } from './systems/origami-drum.ts';
import { buildSolar } from './systems/solar.ts';
import { buildZiggurat } from './systems/ziggurat.ts';

/** Builds closed concrete tiers at the requested detail within one combined budget. */
export function buildBrutalist(
	envelope: Envelope,
	design: BrutalistParams,
	lod: FacadeLod
): FacadeMesh {
	const parts = planTiers(envelope, design, lod).map((plan) => buildTier(plan, lod));
	const mesh = parts.length === 1 ? parts[0] : mergeMeshes(parts);
	if (!fits(mesh, BRUTALIST_LIMITS[lod])) {
		const { vertices, triangles } = mesh.stats;
		throw new RangeError(
			`Brutalist LOD ${lod} exceeds its combined mesh budget (${vertices} vertices, ${triangles} triangles)`
		);
	}
	return mesh;
}

/** Steps down to a simpler profile, and at last to a plain shell, when a tier exceeds its share. */
function buildTier({ tier, design }: TierPlan, lod: FacadeLod): FacadeMesh {
	if (tier.volume.profile || tier.volume.openTop) return buildProfile(tier, design, lod);
	for (const detail of ([0, 1, 2] as const).slice(lod)) {
		const mesh = buildSystem(tier, design, detail);
		if (fits(mesh, design.limits)) return mesh;
	}
	return buildProfile(tier, design, 2);
}

function buildSystem(tier: BrutalistTier, design: TierDesign, lod: FacadeLod): FacadeMesh {
	const drum = drumFrame(tier);
	switch (design.system) {
		case 'isostatic':
			return buildIsostatic(tier, design, lod, drum);
		case 'continua':
			return buildContinua(tier, design, lod, drum);
		case 'cobogo':
			return buildCobogo(tier, design, lod, drum);
		case 'quasicrystal':
			return buildQuasicrystal(tier, design, lod, drum);
		case 'foam':
			return buildFoam(tier, design, lod, drum);
		case 'trabecular':
			return buildTrabecular(tier, design, lod, drum);
		case 'fabric':
			return buildFabric(tier, design, lod, drum);
		case 'acoustic':
			return buildAcoustic(tier, design, lod, drum);
		case 'origami':
			return drum ? buildOrigamiDrum(tier, drum, design, lod) : buildOrigami(tier, design, lod);
		default:
			return drum ? buildDrum(tier, drum, design, lod) : buildWalls(tier, design, lod);
	}
}

/** Builds the straight-walled systems that share the circumferential profiles of `buildDrum`. */
function buildWalls(tier: BrutalistTier, design: TierDesign, lod: FacadeLod): FacadeMesh {
	switch (design.system) {
		case 'pleat':
			return buildPleat(tier, design, lod);
		case 'hypar':
			return buildHypar(tier, design, lod);
		case 'overhang':
			return buildOverhang(tier, design, lod);
		case 'solar':
			return buildSolar(tier, design, lod);
		case 'ziggurat':
			return buildZiggurat(tier, design, lod);
		case 'metabolist':
			return buildMetabolist(tier, design, lod);
		case 'carved':
			return buildCarved(tier, design, lod);
		default:
			return buildMonolith(tier, design, lod);
	}
}

function fits({ stats }: FacadeMesh, [vertices, triangles]: MeshLimits): boolean {
	return stats.vertices <= vertices && stats.triangles <= triangles;
}

function mergeMeshes(parts: readonly FacadeMesh[]): FacadeMesh {
	const total = (key: keyof FacadeMesh['stats']) =>
		parts.reduce((sum, { stats }) => sum + stats[key], 0);
	return {
		opaque: mergeStreams(parts.map(({ opaque }) => opaque)),
		glass: mergeStreams(parts.map(({ glass }) => glass)),
		stats: {
			walls: total('walls'),
			bays: total('bays'),
			floors: total('floors'),
			openings: total('openings'),
			vertices: total('vertices'),
			triangles: total('triangles')
		}
	};
}

function mergeStreams(streams: readonly FacadeMeshBuffers[]): FacadeMeshBuffers {
	const vertexCount = streams.reduce((sum, stream) => sum + stream.vertexCount, 0);
	const triangleCount = streams.reduce((sum, stream) => sum + stream.triangleCount, 0);
	const merged = {
		positions: new Float32Array(vertexCount * 3),
		normals: new Float32Array(vertexCount * 3),
		uvs: new Float32Array(vertexCount * 2),
		matMeta: new Float32Array(vertexCount * 4),
		indices: new Uint32Array(triangleCount * 3)
	};
	let start = 0;
	let face = 0;
	for (const { positions, normals, uvs, matMeta, indices, ...counts } of streams) {
		merged.positions.set(positions, start * 3);
		merged.normals.set(normals, start * 3);
		merged.uvs.set(uvs, start * 2);
		merged.matMeta.set(matMeta, start * 4);
		const first = start;
		merged.indices.set(
			indices.map((index) => first + index),
			face
		);
		start += counts.vertexCount;
		face += counts.triangleCount * 3;
	}
	return { ...merged, vertexCount, triangleCount };
}
