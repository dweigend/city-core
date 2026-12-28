/** Inhabited roofs: a glasshouse on a kerb and a stepped park with a plain or a solar pergola. */

import { MaterialRole } from '../../facade/facade-types.ts';
import type { Point } from './eco-curve.ts';
import {
	bayBorders,
	clamp,
	divideBays,
	type EcoContext,
	type EcoTier,
	type EcoWall,
	fanned
} from './eco-layout.ts';
import {
	buildEdgeCourse,
	buildIntegralTrough,
	buildMound,
	MEMBER_SIDES,
	moundSection
} from './eco-organs.ts';
import { buildRoofBody, SEAT } from './eco-roof-body.ts';
import { buildPergola, PERGOLA_DEPTH } from './eco-roof-pergola.ts';
import { buildSolarPergola } from './eco-solar-pergola.ts';
import { type Section, wallSurfaces } from './eco-surface.ts';

const RIB = 0.07;
/** Beds at LOD 0, 1 and 2 on a fully planted roof. */
const MAX_BEDS = [3, 2, 1] as const;

/** Glazed walls and a hipped glass roof between timber ribs, set back on a closed kerb. */
export function buildGreenhouse(context: EcoContext, tier: EcoTier): void {
	const { height, inReach, outReach, dressed } = tier;
	const face = Math.min(0.25, inReach / 4);
	const eave = height + 1.7 + context.params.depth * 0.3;
	const top = eave + clamp(inReach * 0.35, 0.6, 2.8);
	const { glass } = MaterialRole;
	const section = (): Section => [
		[-inReach, height - SEAT],
		[-face, height - SEAT],
		[-face, eave],
		[-inReach, top]
	];
	buildRoofBody(context, tier, {
		roles: [glass, glass, glass],
		section,
		phase: 0.82,
		isGlass: true
	});
	for (const wall of dressed) {
		const { opaque } = wallSurfaces(context, wall);
		buildEdgeCourse(opaque, {
			columns: [0, wall.width],
			front: Math.min(0.15, outReach),
			back: -face - 0.12,
			y0: height - 0.2,
			y1: height + 0.45
		});
		if (context.lod < 2) buildGlassRibs(context, tier, wall, { face, eave, top });
	}
}

/** Section of a glasshouse in meters: depth of its walls, their upper edge and the ridge. */
interface GlassSection {
	readonly face: number;
	readonly eave: number;
	readonly top: number;
}

/** Eave beam and rafters at the bay borders; the corner rafters follow the hips. */
function buildGlassRibs(
	context: EcoContext,
	{ height, inReach }: EcoTier,
	wall: EcoWall,
	{ face, eave, top }: GlassSection
): void {
	const { opaque } = wallSurfaces(context, wall);
	const { opaque: hip } = wallSurfaces(context, fanned(wall));
	opaque.paint(0.5, 0.1, 0.95);
	const beam = { y0: eave - RIB, y1: eave + RIB, z0: -face - RIB, z1: -face + RIB };
	opaque.wallBox(MaterialRole.timber, { x0: 0, x1: wall.width, ...beam });
	for (const x of bayBorders(divideBays(wall, context.params.bay))) {
		const isCorner = Math.min(x, wall.width - x) < 1e-6;
		const depth = Math.min(inReach, isCorner ? Infinity : hipDepth(wall, x)) * 0.97;
		const rise = ((top - eave) * (depth - face)) / (inReach - face);
		const path: Point[] = [
			[x, height, -face],
			[x, eave, -face],
			[x, eave + rise, -depth]
		];
		(isCorner ? hip : opaque).tube(MaterialRole.timber, path, RIB, MEMBER_SIDES[context.lod]);
	}
}

/** Inward distance at which a rafter at `x` meets the hip of a neighboring roof face. */
function hipDepth({ width, cuts, mitreZone }: EcoWall, x: number): number {
	const toStart = Math.max(x, mitreZone) / Math.max(1e-6, -(cuts.start?.[0] ?? 0));
	const toEnd = Math.max(width - x, mitreZone) / Math.max(1e-6, cuts.end?.[0] ?? 0);
	return Math.min(toStart, toEnd);
}

/** `activity` from which the pergola of a park carries solar arrays and louvers. */
const MIN_SOLAR = 0.45;

/**
 * Planter parapet, stepped beds whose number and height follow `greenery`, and a pergola. Active
 * designs and the solar gallery get the hybrid solar pergola.
 */
export function buildPark(context: EcoContext, tier: EcoTier): void {
	const { height, inReach, outReach } = tier;
	const { greenery, depth, activity, system } = context.params;
	const isSolar = activity >= MIN_SOLAR || system === 'solar-gallery';
	const parapet = Math.min(0.55, inReach * 0.2);
	const out = Math.min(0.15 + depth * 0.25, outReach);
	const count = Math.min(MAX_BEDS[context.lod], 1 + Math.round(greenery * 2));
	const depths = (inReach * 0.8 - parapet) / (count + 1);
	const step = Math.min(1.2 + greenery * 0.8, depths);
	const rise = (0.35 + greenery * 0.9) / count;
	const edges = Array.from({ length: count + 1 }, (_, i) => -parapet - 0.5 * step - i * step);
	const levels = edges.map((_, i) => height + (i + 1) * rise);
	buildBeds(context, tier, edges.slice(0, count), levels);
	for (const wall of tier.dressed) {
		const { opaque } = wallSurfaces(context, wall);
		// Beds reach beyond the mitre zone, so they fan out like the body below them.
		const { opaque: deep } = wallSurfaces(context, fanned(wall));
		const columns = [0, wall.width];
		const trough = { columns, front: out, back: -parapet, y0: height - 0.3, y1: height + 0.65 };
		buildIntegralTrough(opaque, { ...trough, greenery });
		for (let i = 0; i < count; i++) {
			const bed = moundSection(
				deep,
				[edges[i + 1] + 0.05, edges[i] - 0.1],
				levels[i],
				0.1 + greenery * 0.35
			);
			buildMound(deep, columns, () => bed);
		}
		if (context.lod === 2) continue;
		const [y0, y1] = [height, levels[count - 1] + 2.2];
		const [outer, inner] = [edges[0] - 0.2, Math.max(edges[count] - 0.2, -PERGOLA_DEPTH)];
		const pergola = { y0, y1, outer, inner };
		if (isSolar) buildSolarPergola(context, wall, opaque, pergola);
		else buildPergola(context, wall, opaque, pergola);
	}
}

/** Stepped body of all beds: timber risers and planted treads up to the center. */
function buildBeds(
	context: EcoContext,
	tier: EcoTier,
	edges: readonly number[],
	levels: readonly number[]
): void {
	const { height, inReach } = tier;
	const steps = edges.flatMap(
		(z, i): Section => [
			[z, i === 0 ? height - SEAT : levels[i - 1]],
			[z, levels[i]]
		]
	);
	const section: Section = [
		[-inReach, height - SEAT],
		...steps,
		[-inReach, levels[edges.length - 1]]
	];
	const treads = edges.flatMap(() => [MaterialRole.timber, MaterialRole.roof]);
	buildRoofBody(context, tier, { roles: [MaterialRole.roof, ...treads], section: () => section });
}
