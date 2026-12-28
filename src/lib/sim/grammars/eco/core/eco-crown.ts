/**
 * Roof terminations: seven crowns on uncovered tiers and a coping on every setback.
 *
 * All crowns are closed bodies that stand in the roof deck. Overhangs end at party walls.
 */

import { MaterialRole } from '../../facade/facade-types.ts';
import type { EcoCrown } from '../eco-params.ts';
import { trace } from './eco-curve.ts';
import { perimeterWave } from './eco-field.ts';
import {
	bayBorders,
	clamp,
	divideBays,
	type EcoContext,
	type EcoTier,
	type EcoWall
} from './eco-layout.ts';
import { buildBundledPost, buildEdgeCourse } from './eco-organs.ts';
import { buildRoofBody, SEAT } from './eco-roof-body.ts';
import { buildGreenhouse, buildPark } from './eco-roof-garden.ts';
import { type Section, wallSurfaces } from './eco-surface.ts';

/** Straight or curved roof on a flared soffit, in meters above the deck. */
interface Hat {
	/** Projection of the eave in front of the wall. */
	readonly out: number;
	/** Height of the eave underside at a wall position. */
	readonly eave: (wall: EcoWall, x: number) => number;
	readonly fascia: number;
	/** Height of the center. */
	readonly top: number;
	/** Height share between eave and center by inward share `t`. */
	readonly rise: (t: number) => number;
	readonly rows: number;
	readonly step?: number;
}

/** Rows of curved roofs at LOD 0, 1 and 2. */
const CURVE_ROWS = [8, 5, 3] as const;
/** Sections per roof wave at LOD 0, 1 and 2. */
const WAVE_SAMPLES = [12, 8, 5] as const;

/** Builds the roof termination of one tier. */
export function buildEcoCrown(context: EcoContext, tier: EcoTier): void {
	if (tier.isCovered) buildCoping(context, tier);
	else CROWNS[context.params.crown](context, tier);
}

const CROWNS: Readonly<Record<EcoCrown, (context: EcoContext, tier: EcoTier) => void>> = {
	overhang: buildOverhang,
	vault: buildVault,
	wave: buildWave,
	pitch: buildPitch,
	canopy: buildCanopy,
	greenhouse: buildGreenhouse,
	park: buildPark
};

/** Parapet along the edge of a setback. */
function buildCoping(context: EcoContext, tier: EcoTier): void {
	const { height, dressed, inReach, outReach } = tier;
	for (const wall of dressed) {
		buildEdgeCourse(wallSurfaces(context, wall).opaque, {
			columns: [0, wall.width],
			front: Math.min(0.15, outReach),
			back: -Math.min(0.25, inReach / 2),
			y0: height - 0.2,
			y1: height + 0.35
		});
	}
}

/** Deep flat eave with a flared soffit. */
function buildOverhang(context: EcoContext, tier: EcoTier): void {
	const top = 0.45 + Math.min(0.6, tier.inReach * 0.07);
	const out = clamp(context.params.depth, 0.5, 2);
	buildHat(context, tier, { out, eave: () => 0.16, fascia: 0.2, top, rise: (t) => t, rows: 1 });
}

/** Vault that springs from a slim eave. */
function buildVault(context: EcoContext, tier: EcoTier): void {
	const top = 0.35 + clamp(tier.inReach * 0.36, 0.8, 3.4);
	const out = clamp(context.params.depth * 0.45, 0.3, 0.9);
	const rise = (t: number) => Math.sqrt(1 - (1 - t) ** 2);
	const rows = CURVE_ROWS[context.lod];
	buildHat(context, tier, { out, eave: () => 0.08, fascia: 0.2, top, rise, rows });
}

/** Eave that swings up and down around the building and calms toward the center. */
function buildWave(context: EcoContext, tier: EcoTier): void {
	const { depth, bay } = context.params;
	const swing = clamp(depth * 0.7, 0.5, 1.3);
	const length = bay * 2;
	buildHat(context, tier, {
		out: clamp(depth, 0.6, 1.8),
		eave: (wall, x) => 0.12 + swing * perimeterWave(tier, wall, x, length),
		fascia: 0.22,
		top: 0.6 + swing,
		rise: (t) => t * t * (3 - 2 * t),
		rows: CURVE_ROWS[context.lod],
		step: length / WAVE_SAMPLES[context.lod]
	});
}

/** Hipped roof. */
function buildPitch(context: EcoContext, tier: EcoTier): void {
	const top = 0.3 + clamp(tier.inReach * 0.5, 0.8, 4.5);
	const out = clamp(context.params.depth * 0.6, 0.4, 1.2);
	buildHat(context, tier, { out, eave: () => 0.05, fascia: 0.2, top, rise: (t) => t, rows: 1 });
}

/** Roof solid with a timber soffit, a trim fascia and one covering from eave to center. */
function buildHat(context: EcoContext, tier: EcoTier, hat: Hat): void {
	const { height, inReach, outReach } = tier;
	const { eave, fascia, top, rise, rows, step } = hat;
	const { roof, timber, trim } = MaterialRole;
	const section = (wall: EcoWall, x: number): Section => {
		// The eave of a party wall ends in the wall plane.
		const out = wall.isParty ? 0 : Math.min(hat.out, outReach);
		const low = height + (wall.isParty ? 0 : eave(wall, x));
		const high = height + eave(wall, x) + fascia;
		const cover = trace(rows, (t): readonly [number, number] => {
			// Rows crowd toward the eave, where vaults are steepest.
			const share = rows > 1 ? t ** 1.6 : t;
			return [out - (out + inReach) * share, high + (height + top - high) * rise(share)];
		});
		return [[-inReach, height - SEAT], [0, height - SEAT], [out, low], ...cover];
	};
	const roles = [roof, timber, trim, ...Array.from({ length: rows }, () => roof)];
	buildRoofBody(context, tier, { roles, section, step, isSmooth: rows > 1 });
}

/** Photovoltaic roof that floats above the deck on bundled posts. */
function buildCanopy(context: EcoContext, tier: EcoTier): void {
	const { depth, bay } = context.params;
	const { height, inReach, outReach } = tier;
	const y = height + 2.3 + depth * 0.2;
	const overhang = Math.min(clamp(depth, 0.5, 1.8), outReach);
	const slab =
		(inner: number, y0: number, y1: number) =>
		(wall: EcoWall): Section => {
			const out = wall.isParty ? 0 : overhang - inner;
			return [
				[-inReach, y0 + 0.4],
				[out, y0],
				[out, y1],
				[-inReach, y1 + 0.4]
			];
		};
	const { timber, trim, metal, spandrel } = MaterialRole;
	buildRoofBody(context, tier, { roles: [timber, trim, trim], section: slab(0, y, y + 0.16) });
	const modules = slab(0.14, y + 0.18, y + 0.3);
	buildRoofBody(context, tier, { roles: [metal, metal, spandrel], section: modules, phase: 0.97 });
	const z = -Math.min(0.6, inReach / 3);
	for (const wall of tier.dressed) {
		const { opaque } = wallSurfaces(context, wall);
		for (const x of bayBorders(divideBays(wall, bay))) {
			const [foot, head] = [[x, height - SEAT, z] as const, [x, y + 0.05, z] as const];
			buildBundledPost(opaque, { foot, head, radius: 0.15, poles: 3 });
		}
	}
}
