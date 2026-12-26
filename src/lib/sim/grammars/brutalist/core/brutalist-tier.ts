/** Splits a Brutalist building into tiers that share its floor grid, seed and mesh budget. */

import { ShapeUtils } from 'three/src/extras/ShapeUtils.js';
import { Vector2 } from 'three/src/math/Vector2.js';
import type { Envelope } from '../../../envelope/envelope.ts';
import type { Scope } from '../../../envelope/envelope-scope.ts';
import type { TierVolume } from '../../../envelope/envelope-volume.ts';
import { tierProfile, widestProfileRing } from '../../../envelope/volume-profile.ts';
import type { FacadeLod } from '../../facade/facade-types.ts';
import type { BrutalistParams } from '../brutalist-params.ts';

/** Largest vertex and triangle count of a mesh, summed over both streams. */
export type MeshLimits = readonly [vertices: number, triangles: number];

/** Combined limits for each facade LOD; all of them stay below 16-bit GPU vertex addressing. */
export const BRUTALIST_LIMITS: readonly MeshLimits[] = [
	[60000, 48000],
	[20000, 14000],
	[3200, 1600]
];

/** One tier in world meters with the building's shared datum, floor height and seed. */
export interface BrutalistTier {
	readonly key: string;
	readonly volume: TierVolume;
	/** Root wall scopes of this tier in ring order. */
	readonly walls: readonly Scope[];
	readonly datum: number;
	readonly floorHeight: number;
	readonly seed: number;
}

/** Authored design with the ground, crown and mesh share that apply to one tier. */
export interface TierDesign extends Omit<BrutalistParams, 'base'> {
	/** Authored ground construction, or `flush` for a tier that stands on another one. */
	readonly base: BrutalistParams['base'] | 'flush';
	/** Whether another tier stands on this one, whose top then closes level without a parapet. */
	readonly covered: boolean;
	readonly limits: MeshLimits;
}

/** One tier and the design it is built with. */
export interface TierPlan {
	readonly tier: BrutalistTier;
	readonly design: TierDesign;
}

const CONTACT = 1e-4;
/** Solid band in meters that ends a tier below a setback. */
const COVERED_CROWN = 1.2;
/** Lowest elevated tier in meters that still carries service cores. */
const CORE_HEIGHT = 8;

/** Whether the ground storey stands on a recessed foot instead of the full footprint. */
export function hasRecessedFoot(base: TierDesign['base']): boolean {
	return base === 'piers' || base === 'arcade';
}

/** Plans every tier with its contacts and a budget share weighted by wall area. */
export function planTiers(envelope: Envelope, design: BrutalistParams, lod: FacadeLod): TierPlan[] {
	const { datum, floorHeight, seed, roots } = envelope;
	const { tiers } = envelope.volume;
	const areas = tiers.map(wallArea);
	const total = areas.reduce((sum, area) => sum + area, 0);
	return tiers.map((volume, i) => {
		const walls = roots.filter(
			({ label, context }) => label === 'Wall' && context.tier === volume.tierIndex
		);
		// Half of the budget is split evenly, so that small tiers keep their shell and cores.
		const share = tiers.length === 1 ? 1 : (areas[i] / total + 1 / tiers.length) / 2;
		const tier = { key: volume.key, volume, walls, datum, floorHeight, seed };
		return { tier, design: tierDesign(volume, tiers, design, scaled(lod, share)) };
	});
}

function tierDesign(
	volume: TierVolume,
	tiers: readonly TierVolume[],
	design: BrutalistParams,
	limits: MeshLimits
): TierDesign {
	const others = tiers.filter((tier) => tier !== volume);
	const covered = others.some((tier) => crosses(tier, volume.topY) && overlaps(tier, volume));
	const elevated = others.some((tier) => reaches(tier, volume.bottomY) && overlaps(tier, volume));
	const height = volume.topY - volume.bottomY;
	const base = elevated ? 'flush' : design.base;
	if (!covered) {
		const cores = elevated && height < CORE_HEIGHT ? 0 : design.cores;
		return { ...design, base, cores, covered, limits };
	}
	// A cantilever that steps back upward would leave the next tier without support at its rim.
	const gradient = design.system === 'overhang' ? Math.abs(design.gradient) : design.gradient;
	const crown = Math.min(design.crown, COVERED_CROWN);
	return { ...design, base, gradient, crown, cores: 0, covered, limits };
}

function scaled(lod: FacadeLod, share: number): MeshLimits {
	const [vertices, triangles] = BRUTALIST_LIMITS[lod];
	return [Math.floor(vertices * share), Math.floor(triangles * share)];
}

function wallArea({ ring, bottomY, topY }: TierVolume): number {
	const perimeter = ring.reduce((sum, [x, z], i) => {
		const [nextX, nextZ] = ring[(i + 1) % ring.length];
		return sum + Math.hypot(nextX - x, nextZ - z);
	}, 0);
	return perimeter * (topY - bottomY);
}

/** Whether a tier starts at or below an elevation and continues above it. */
function crosses({ bottomY, topY }: TierVolume, y: number): boolean {
	return bottomY <= y + CONTACT && topY > y + CONTACT;
}

/** Whether a tier starts below an elevation and rises at least up to it. */
function reaches({ bottomY, topY }: TierVolume, y: number): boolean {
	return bottomY < y - CONTACT && topY >= y - CONTACT;
}

/** Tests whether two footprints share floor area; walls that merely touch do not count. */
function overlaps(first: TierVolume, second: TierVolume): boolean {
	const others = footprintTriangles(second);
	return footprintTriangles(first).some((triangle) =>
		others.some((other) => !separated(triangle, other) && !separated(other, triangle))
	);
}

function footprintTriangles(tier: TierVolume): Vector2[][] {
	const ring = widestProfileRing(tierProfile(tier)).map(([x, z]) => new Vector2(x, z));
	return ShapeUtils.triangulateShape(ring, []).map((face) => face.map((id) => ring[id]));
}

/** Looks for an edge of the first triangle that keeps the second one on its outer side. */
function separated(triangle: readonly Vector2[], other: readonly Vector2[]): boolean {
	return triangle.some((start, i) => {
		const edge = triangle[(i + 1) % 3].clone().sub(start);
		const inside = edge.cross(triangle[(i + 2) % 3].clone().sub(start));
		return other.every((point) => {
			const side = edge.cross(point.clone().sub(start)) * Math.sign(inside);
			return side <= CONTACT * edge.length();
		});
	});
}
