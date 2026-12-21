/** Plans occupied courses and emits full openings or one distant panel per profile interval. */

import { edgeNormal } from '../../envelope/ring-mitre.ts';
import type { Vec3 } from '../../ports.ts';
import { MaterialRole as Role } from '../facade/facade-types.ts';
import { type WallCourse, wallCourse } from './industrial-courses.ts';
import type { IndustrialMeta, IndustrialVertex } from './industrial-mesh.ts';
import type { SurfaceOccupancy } from './industrial-occupancy.ts';
import { isAttic, isGround, type OpeningPlan, planOpening } from './industrial-opening-plan.ts';
import { emitOpening } from './industrial-openings.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { type HullStreams, SurfaceMeta, solidStrip } from './industrial-surfaces.ts';
import {
	type BuildingLattice,
	bayCount,
	edgeWidth,
	type TierLattice
} from './industrial-topology.ts';

interface CoursePlan {
	readonly course: WallCourse;
	readonly openings: readonly (OpeningPlan | null)[];
}

/** Semantic count of dressed wall faces, bays, courses and cutouts. */
export interface HullCounts {
	walls: number;
	bays: number;
	floors: number;
	openings: number;
}

/** Called after a non-party opening is emitted. */
export type OpeningDetail = (course: WallCourse, plan: OpeningPlan) => void;

/** Builds wall panels and counts semantic walls, bays, floors and emitted openings. */
export function emitHull(
	streams: HullStreams,
	lattice: BuildingLattice,
	params: IndustrialParams,
	occupancy: SurfaceOccupancy,
	detail: OpeningDetail
): HullCounts {
	const counts = { walls: 0, bays: 0, floors: 0, openings: 0 };
	const deferred: CoursePlan[] = [];
	const louvers = streams.lod === 0 && params.louvers;
	let highestGlass = -Infinity;
	function emit(course: WallCourse): void {
		const openings = planBays(course, occupancy, params);
		if (!louvers) {
			counts.openings += emitCourse(streams, { course, openings }, params, -Infinity, detail);
			return;
		}
		if (course.top > highestGlass && openings.some((opening) => opening?.fill === 'glass')) {
			highestGlass = course.top;
		}
		deferred.push({ course, openings });
	}
	for (const tier of lattice.tiers) emitTier(streams, tier, params, counts, emit);
	for (const plan of deferred) {
		counts.openings += emitCourse(streams, plan, params, highestGlass, detail);
	}
	return counts;
}

function emitTier(
	streams: HullStreams,
	tier: TierLattice,
	params: IndustrialParams,
	counts: HullCounts,
	emit: (course: WallCourse) => void
): void {
	const floors = tier.storeys.length - 1;
	for (let edge = 0; edge < tier.edgeRoles.length; edge++) {
		const party = tier.edgeRoles[edge] === 'party';
		const width = edgeWidth(tier.reference, edge);
		const bays = party ? 1 : bayCount(width, params.bayWidth);
		if (!party) {
			counts.walls++;
			counts.bays += bays;
			counts.floors += floors;
		}
		if (streams.lod === 2 || party) {
			emitUncutWall(streams, tier, edge, bays, width, party);
			continue;
		}
		for (let i = 0; i < floors; i++) emit(wallCourse(tier, edge, i, bays));
	}
}

/** A straight wall needs no subdivisions at floor boundaries. Curved walls keep every fold. */
function emitUncutWall(
	streams: HullStreams,
	tier: TierLattice,
	edge: number,
	bays: number,
	width: number,
	party: boolean
): void {
	const { profile, volume, storeys } = tier;
	const [x, z] = edgeNormal(tier.reference, edge);
	const outward: Vec3 = [x, 0, z];
	const inward: Vec3 = [-x, 0, -z];
	const meta: IndustrialMeta = party
		? SurfaceMeta.wall
		: [Role.distant, bays, storeys.length - 1, 0];
	const next = (edge + 1) % tier.reference.length;
	const height = volume.topY - volume.bottomY;
	const vertex = (level: number, corner: number, u: number): IndustrialVertex => {
		const station = profile[level] ?? profile[0];
		const y = profile[level]?.y ?? volume.topY;
		const [x, z] = station.ring[corner];
		const v = y - volume.bottomY;
		return { position: [x, y, z], uv: party ? [u * width, v] : [u, v / height] };
	};
	let left = vertex(0, edge, 0);
	let right = vertex(0, next, 1);
	for (let i = 1; i < Math.max(2, profile.length); i++) {
		const upperLeft = vertex(i, edge, 0);
		const upperRight = vertex(i, next, 1);
		const panel = [left, right, upperRight, upperLeft] as const;
		streams.opaque.quad(panel, outward, meta);
		if (streams.interior) streams.opaque.quad(panel, inward, SurfaceMeta.interior);
		left = upperLeft;
		right = upperRight;
	}
}

function planBays(
	course: WallCourse,
	occupancy: SurfaceOccupancy,
	params: IndustrialParams
): (OpeningPlan | null)[] {
	const { tier, edge, storey, bays } = course;
	const openings: (OpeningPlan | null)[] = [];
	for (let bay = 0; bay < bays; bay++) {
		const opening = planOpening(course, bay, params);
		const free = opening && occupancy.claimOpening(tier.volume.tierIndex, edge, storey, bay);
		openings.push(free ? opening : null);
	}
	return openings;
}

function emitCourse(
	streams: HullStreams,
	{ course, openings }: CoursePlan,
	params: IndustrialParams,
	louverTop: number,
	detail: OpeningDetail
): number {
	const meta =
		isGround(course) && params.zoning === 'plinth-gate' ? SurfaceMeta.plinth : SurfaceMeta.wall;
	const clear = clearCourse(course, params);
	let count = 0;
	let start = 0;
	for (let bay = 0; bay < openings.length; bay++) {
		const opening = openings[bay];
		if (!opening) continue;
		const left = bay / course.bays;
		if (left > start) solidStrip(streams, course, [start, left, 0, 1], meta);
		start = (bay + 1) / course.bays;
		const louver = course.top === louverTop && opening.fill === 'glass';
		const plan = louver ? { ...opening, fill: 'louver' as const } : opening;
		emitOpening(streams, course, [left, start], plan, meta, clear && plan.fill === 'glass');
		detail(course, plan);
		count++;
	}
	if (start < 1) solidStrip(streams, course, [start, 1, 0, 1], meta);
	return count;
}

function clearCourse(course: WallCourse, params: IndustrialParams): boolean {
	if (params.glass === 'transparent') return true;
	return (
		params.glass === 'mixed' &&
		(isGround(course) || (params.zoning === 'attic-crown' && isAttic(course)))
	);
}
