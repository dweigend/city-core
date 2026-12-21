/** Plans and emits occupied and exposed industrial wall courses at LOD 0–2. */

import { type FacadeLod, MaterialRole as Role } from '../facade/facade-types.ts';
import { type WallCourse, wallCourse } from './industrial-courses.ts';
import { SurfaceOccupancy } from './industrial-occupancy.ts';
import { isAttic, isGround, type OpeningPlan, planOpening } from './industrial-opening-plan.ts';
import { emitOpening } from './industrial-openings.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { type HullStreams, SurfaceMeta, solidStrip } from './industrial-surfaces.ts';
import { type BuildingLattice, edgeWidth, type TierLattice } from './industrial-topology.ts';

interface CoursePlan {
	readonly course: WallCourse;
	readonly party: boolean;
	readonly openings: readonly (OpeningPlan | null)[];
}

interface HullCounts {
	walls: number;
	bays: number;
	floors: number;
	openings: number;
}

/** Builds wall panels and counts semantic walls, bays, floors and emitted openings. */
export function emitHull(
	streams: HullStreams,
	lattice: BuildingLattice,
	params: IndustrialParams,
	lod: FacadeLod
): HullCounts {
	const occupancy = new SurfaceOccupancy(lattice);
	const counts = { walls: 0, bays: 0, floors: 0, openings: 0 };
	const courses = lattice.tiers.flatMap((tier) => planTier(tier, occupancy, params, lod, counts));
	const louverTop = params.louvers && lod === 0 ? highestGlazing(courses) : -Infinity;
	for (const plan of courses) {
		counts.openings += emitCourse(streams, plan, params, lod, louverTop);
	}
	return counts;
}

function planTier(
	tier: TierLattice,
	occupancy: SurfaceOccupancy,
	params: IndustrialParams,
	lod: FacadeLod,
	counts: HullCounts
): CoursePlan[] {
	const { tierIndex } = tier.volume;
	const floors = tier.storeys.length - 1;
	return tier.edgeRoles.flatMap((_, edge) => {
		const party = occupancy.isParty(tierIndex, edge);
		const bays = party
			? 1
			: Math.max(1, Math.round(edgeWidth(tier.reference, edge) / params.bayWidth));
		if (!party) {
			counts.walls++;
			counts.bays += bays;
			counts.floors += floors;
		}
		return Array.from({ length: floors }, (_, storey) => {
			const course = wallCourse(tier, edge, storey, bays);
			const openings = party || lod === 2 ? [] : planBays(course, occupancy, params);
			return { course, party, openings };
		});
	});
}

function planBays(
	course: WallCourse,
	occupancy: SurfaceOccupancy,
	params: IndustrialParams
): (OpeningPlan | null)[] {
	return Array.from({ length: course.bays }, (_, bay) => {
		const opening = planOpening(course, bay, params);
		const { tier, edge, storey } = course;
		if (opening && occupancy.claimOpening(tier.volume.tierIndex, edge, storey, bay)) return opening;
		return null;
	});
}

function highestGlazing(courses: readonly CoursePlan[]): number {
	let top = -Infinity;
	for (const { course, openings } of courses) {
		if (course.top > top && openings.some((opening) => opening?.fill === 'glass')) top = course.top;
	}
	return top;
}

function emitCourse(
	streams: HullStreams,
	{ course, party, openings }: CoursePlan,
	params: IndustrialParams,
	lod: FacadeLod,
	louverTop: number
): number {
	if (party) {
		solidStrip(streams, course, [0, 1, 0, 1], SurfaceMeta.wall);
		return 0;
	}
	if (lod === 2) {
		solidStrip(
			streams,
			course,
			[0, 1, 0, 1],
			[Role.distant, course.bays, course.tier.storeys.length - 1, 0]
		);
		return 0;
	}
	const meta =
		isGround(course) && params.zoning === 'plinth-gate' ? SurfaceMeta.plinth : SurfaceMeta.wall;
	let count = 0;
	for (const [bay, opening] of openings.entries()) {
		const span = [bay / course.bays, (bay + 1) / course.bays] as const;
		if (!opening) {
			solidStrip(streams, course, [...span, 0, 1], meta);
			continue;
		}
		const fill = course.top === louverTop && opening.fill === 'glass' ? 'louver' : opening.fill;
		const clear = fill === 'glass' && clearCourse(course, params);
		emitOpening(streams, course, span, { ...opening, fill }, meta, clear);
		count++;
	}
	return count;
}

function clearCourse(course: WallCourse, params: IndustrialParams): boolean {
	if (params.glass === 'transparent') return true;
	return (
		params.glass === 'mixed' &&
		(isGround(course) || (params.zoning === 'attic-crown' && isAttic(course)))
	);
}
