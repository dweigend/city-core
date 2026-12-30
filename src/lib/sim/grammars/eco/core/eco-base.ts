/**
 * Ground floors: plinth, piloti hall, planted terraces and earth berm.
 *
 * The base owns every dressed wall of a ground tier from the ground to `tier.facadeY0` and ends in
 * a string course on which the system above can stand.
 */

import { MaterialRole } from '../../facade/facade-types.ts';
import { ECO_FAMILIES, type EcoBase, type EcoParams, type EcoSystem } from '../eco-params.ts';
import { type Point, trace } from './eco-curve.ts';
import { perimeterWave } from './eco-field.ts';
import {
	bayBorders,
	clamp,
	divideBays,
	type EcoContext,
	type EcoTier,
	type EcoWall
} from './eco-layout.ts';
import {
	buildBundledPost,
	buildEdgeCourse,
	buildIntegralTrough,
	buildMound
} from './eco-organs.ts';
import { buildThermalWall } from './eco-shell.ts';
import { type OrganicSurface, type Section, wallSurfaces } from './eco-surface.ts';

/** One ground-floor wall under construction. */
interface BaseWall {
	readonly context: EcoContext;
	readonly tier: EcoTier;
	readonly wall: EcoWall;
	readonly opaque: OrganicSurface;
	/** Height of the ground floor in meters. */
	readonly top: number;
}

/** Ground floors below this height keep only a blind socle, in meters. */
const MIN_HALL = 2.4;
const BELT = 0.22;
/** Depth of the slab above the piloti hall. */
const SLAB = 0.35;
/** Distance between cross-sections of curved ground at LOD 0, 1 and 2, in meters. */
const WAVE_STEP = [1, 2, 4] as const;
const WAVE_LENGTH = 9;
const BERM_ROWS = [7, 4, 2] as const;
const TERRACES = [3, 2, 1] as const;

/** Farthest reach in meters of the steps or the bank in front of a ground wall; other bases have none. */
export function podiumReach({ base, depth }: Pick<EcoParams, 'base' | 'depth'>): number {
	if (base === 'terrace') return clamp(depth * 1.4, 1.2, 2.8);
	return base === 'earthberm' ? clamp(depth * 1.7, 1.4, 3.2) : 0;
}

/** Builds the ground floor of a tier that stands on the ground, and nothing for upper tiers. */
export function buildEcoBase(context: EcoContext, tier: EcoTier): void {
	if (!tier.isGround) return;
	const top = tier.facadeY0;
	for (const wall of tier.dressed) {
		const base = { context, tier, wall, opaque: wallSurfaces(context, wall).opaque, top };
		if (top < MIN_HALL) {
			buildThermalWall(context, tier, wall, { y0: 0, y1: top, inset: 0, storeys: [] });
			buildSocle(base, top - BELT);
		} else BASES[context.params.base](base);
		buildEdgeCourse(base.opaque, {
			columns: [0, wall.width],
			front: Math.min(0.2, tier.outReach),
			back: 0,
			y0: top - BELT,
			y1: top
		});
	}
}

const BASES: Readonly<Record<EcoBase, (base: BaseWall) => void>> = {
	plinth: buildPlinth,
	piloti: buildPiloti,
	terrace: buildTerraces,
	earthberm: buildBerm
};

/** Windows above a battered socle. */
function buildPlinth(base: BaseWall): void {
	const height = 0.75;
	buildGroundWall(base, height + 0.25);
	buildSocle(base, height);
}

/** Battered stone socle under a projecting drip ledge. */
function buildSocle({ context, tier, wall, opaque }: BaseWall, height: number): void {
	const toe = Math.min(clamp(context.params.depth * 0.4, 0.2, 0.7), tier.outReach);
	const crest = toe * 0.55;
	opaque.paint(0.45, 0.1, 0.85);
	opaque.sweep(MaterialRole.plinth, [0, wall.width], () => [
		[0, 0],
		[toe, 0],
		[crest, height],
		[0, height]
	]);
	buildEdgeCourse(opaque, {
		columns: [0, wall.width],
		front: Math.min(crest + 0.1, tier.outReach),
		back: 0,
		y0: height - 0.03,
		y1: height + 0.12
	});
}

/** Recessed glazed hall behind posts that carry the slab edge. */
function buildPiloti({ context, tier, wall, opaque, top }: BaseWall): void {
	const inset = Math.min(clamp(context.params.depth, 0.9, 2), tier.inReach * 0.4);
	const y1 = top - SLAB;
	buildThermalWall(context, tier, wall, {
		y0: 0,
		y1,
		inset,
		storeys: tier.storeys.slice(0, 1),
		solid: 0.25,
		sill: 0.12
	});
	opaque.paint(0.5, 0.1, 0.95);
	opaque.panel(MaterialRole.trim, 0, wall.width, y1, top, 0);
	const bays = divideBays(wall, context.params.bay);
	const z = -Math.min(0.32, inset / 2);
	for (const x of bayBorders(bays)) {
		if (isBundled(context.params.system)) {
			const post = { foot: [x, 0, z], head: [x, y1, z], radius: 0.24, poles: 5 } as const;
			buildBundledPost(opaque, post);
		} else buildStruts(opaque, [x, 0, z], y1, bays[0].width * 0.2);
	}
}

/** Pair of straight struts from one foot to the slab; struts past a building corner are left out. */
function buildStruts(opaque: OrganicSurface, foot: Point, y1: number, spread: number): void {
	const { width, facets } = opaque.wall;
	for (const side of [-1, 1]) {
		const x = foot[0] + side * spread;
		if (facets === 1 && (x < 0 || x > width)) continue;
		buildBundledPost(opaque, { foot, head: [x, y1, foot[2]], radius: 0.14, poles: 1 });
	}
}

/** Stepped planter podium whose fronts swing around the building. */
function buildTerraces(base: BaseWall): void {
	const { context, tier, wall, opaque, top } = base;
	const steps = TERRACES[context.lod];
	const height = Math.min(1.35, top * 0.5);
	const reach = Math.min(podiumReach(context.params), tier.outReach);
	buildGroundWall(base, height + 0.25);
	for (let step = 0; step < steps; step++) {
		const share = 1 - step / steps;
		buildIntegralTrough(opaque, {
			columns: waveColumns(context, wall),
			front: (x) => reach * share * (0.8 + 0.2 * perimeterWave(tier, wall, x, WAVE_LENGTH)),
			back: 0,
			y0: 0,
			y1: (height * (step + 1)) / steps,
			greenery: context.params.greenery * 0.6,
			role: MaterialRole.plinth
		});
	}
}

/** Planted earth bank that leans against the wall and swells around the building. */
function buildBerm(base: BaseWall): void {
	const { context, tier, wall, opaque, top } = base;
	const height = Math.min(1.5, top * 0.5);
	const reach = Math.min(podiumReach(context.params), tier.outReach);
	buildGroundWall(base, height + 0.2);
	const bank = (x: number): Section => {
		const swell = perimeterWave(tier, wall, x, WAVE_LENGTH);
		const [toe, crest] = [reach * (0.7 + 0.3 * swell), height * (0.65 + 0.35 * swell)];
		const slope = trace(BERM_ROWS[context.lod], (t): readonly [number, number] => {
			return [toe * (1 - t), crest * t * t * (3 - 2 * t)];
		});
		return [[0, 0], ...slope];
	};
	buildMound(opaque, waveColumns(context, wall), bank);
}

function buildGroundWall({ context, tier, wall, top }: BaseWall, sill: number): void {
	const storeys = tier.storeys.slice(0, 1);
	buildThermalWall(context, tier, wall, { y0: 0, y1: top, inset: 0, storeys, solid: 0.4, sill });
}

/** Evenly spaced cross-sections for contours that swing along a wall. */
function waveColumns({ lod }: EcoContext, { width }: EcoWall): number[] {
	const count = Math.max(1, Math.ceil(width / WAVE_STEP[lod]));
	return trace(count, (t) => t * width);
}

/** Bamboo and timber systems stand on bundled poles, all others on V-struts. */
function isBundled(system: EcoSystem): boolean {
	const timber: readonly EcoSystem[] = ECO_FAMILIES.timber;
	return timber.includes(system);
}
