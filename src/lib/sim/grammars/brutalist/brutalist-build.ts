/** Dispatches every tier to its architectural system and merges the budgeted facade streams. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { FacadeLod, FacadeMesh, FacadeMeshBuffers } from '../facade/facade-types.ts';
import type { BrutalistParams } from './brutalist-params.ts';
import { BRUTALIST_LIMITS, fitsMesh } from './core/brutalist-limits.ts';
import { buildProfile } from './core/brutalist-profile.ts';
import {
	type BrutalistTier,
	planTiers,
	type TierDesign,
	type TierPlan
} from './core/brutalist-tier.ts';
import { buildDrum } from './core/drum.ts';
import { type DrumFrame, drumFrame } from './core/drum-shell.ts';
import { buildAcoustic } from './systems/acoustic.ts';
import { buildCarved } from './systems/carved.ts';
import {
	buildCobogo,
	buildFoam,
	buildQuasicrystal,
	buildTrabecular
} from './systems/cell-systems.ts';
import { buildContinua } from './systems/continua.ts';
import { buildFabric } from './systems/fabric.ts';
import { buildHypar } from './systems/hypar.ts';
import { buildIsostatic } from './systems/isostatic.ts';
import { buildMetabolist } from './systems/metabolist.ts';
import { buildMonolith } from './systems/monolith.ts';
import { buildOrigami } from './systems/origami.ts';
import { buildOrigamiDrum } from './systems/origami-drum.ts';
import { buildOverhang } from './systems/overhang.ts';
import { buildPleat } from './systems/pleat.ts';
import { buildSolar } from './systems/solar.ts';
import { buildZiggurat } from './systems/ziggurat.ts';

type TierBuilder = (
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	drum?: DrumFrame
) => FacadeMesh;

/** Every system chooses its drum policy explicitly, including the shared circular profile. */
const SYSTEMS: Record<BrutalistParams['system'], TierBuilder> = {
	monolith: withDrum(buildMonolith),
	pleat: withDrum(buildPleat),
	hypar: withDrum(buildHypar),
	continua: buildContinua,
	overhang: buildOverhang,
	isostatic: buildIsostatic,
	cobogo: buildCobogo,
	fabric: buildFabric,
	acoustic: buildAcoustic,
	origami: (tier, design, lod, drum) =>
		drum ? buildOrigamiDrum(tier, drum, design, lod) : buildOrigami(tier, design, lod),
	quasicrystal: buildQuasicrystal,
	foam: buildFoam,
	trabecular: buildTrabecular,
	solar: withDrum(buildSolar),
	carved: withDrum(buildCarved),
	ziggurat: withDrum(buildZiggurat),
	metabolist: withDrum(buildMetabolist)
};

/** Builds closed concrete tiers at the requested detail within one combined budget. */
export function buildBrutalist(
	envelope: Envelope,
	design: BrutalistParams,
	lod: FacadeLod
): FacadeMesh {
	const parts = planTiers(envelope, design, lod).map((plan) => buildTier(plan, lod));
	const mesh = parts.length === 1 ? parts[0] : mergeMeshes(parts);
	if (!fitsMesh(mesh, BRUTALIST_LIMITS[lod])) {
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
	const build = SYSTEMS[design.system];
	const drum = drumFrame(tier);
	for (const detail of ([0, 1, 2] as const).slice(lod)) {
		const mesh = build(tier, design, detail, drum);
		if (fitsMesh(mesh, design.limits)) return mesh;
	}
	return buildProfile(tier, design, 2);
}

/** Hands circular tiers to the shared drum, so that the system only builds straight walls. */
function withDrum(walls: TierBuilder): TierBuilder {
	return (tier, design, lod, drum) =>
		drum ? buildDrum(tier, drum, design, lod) : walls(tier, design, lod);
}

/** Concatenates the tiers in authored order, offsetting indices per stream. */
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
