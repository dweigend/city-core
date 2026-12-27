/** Dispatches every tier to its architectural system and merges the budgeted facade streams. */

import type { Envelope } from '../../envelope/envelope.ts';
import type { FacadeLod, FacadeMesh } from '../facade/facade-types.ts';
import type { BrutalistParams } from './brutalist-params.ts';
import { buildProfile } from './core/brutalist-profile.ts';
import {
	BRUTALIST_LIMITS,
	type BrutalistTier,
	type MeshLimits,
	planTiers,
	type TierDesign,
	type TierPlan
} from './core/brutalist-tier.ts';
import { buildDrum } from './core/drum.ts';
import { type DrumFrame, drumFrame } from './core/drum-shell.ts';
import { mergeMeshes } from './core/tier-mesh.ts';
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
	monolith: withProfile(buildMonolith),
	pleat: withProfile(buildPleat),
	hypar: withProfile(buildHypar),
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
	solar: withProfile(buildSolar),
	carved: withProfile(buildCarved),
	ziggurat: withProfile(buildZiggurat),
	metabolist: withProfile(buildMetabolist)
};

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
	const build = SYSTEMS[design.system];
	const drum = drumFrame(tier);
	for (const detail of ([0, 1, 2] as const).slice(lod)) {
		const mesh = build(tier, design, detail, drum);
		if (fits(mesh, design.limits)) return mesh;
	}
	return buildProfile(tier, design, 2);
}

function withProfile(walls: TierBuilder): TierBuilder {
	return (tier, design, lod, drum) =>
		drum ? buildDrum(tier, drum, design, lod) : walls(tier, design, lod);
}

function fits({ stats }: FacadeMesh, [vertices, triangles]: MeshLimits): boolean {
	return stats.vertices <= vertices && stats.triangles <= triangles;
}
