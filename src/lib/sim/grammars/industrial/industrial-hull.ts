/** Plans occupied courses, emits their openings and counts the dressed facade. */

import { type WallCourse, wallCourse } from './industrial-courses.ts';
import { INDUSTRIAL_DETAIL } from './industrial-detail.ts';
import { emitFlatWall } from './industrial-flat-wall.ts';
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
	/** Exposed tier edges, excluding party walls. */
	walls: number;
	/** Sum of bay counts across exposed edges. */
	bays: number;
	/** Sum of storey counts across exposed edges. */
	floors: number;
	/** Cutouts with actual geometry, excluding procedural LOD 2 panes. */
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
	const louvers = params.louvers && streams.detail >= INDUSTRIAL_DETAIL.fixtures;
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
		const bays = party ? 1 : bayCount(edgeWidth(tier.reference, edge), params.bayWidth);
		if (!party) {
			counts.walls++;
			counts.bays += bays;
			counts.floors += floors;
		}
		if (streams.lod === 2 || party) {
			emitFlatWall(streams, tier, edge, bays, params);
			continue;
		}
		for (let i = 0; i < floors; i++) emit(wallCourse(tier, edge, i, bays));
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
		const { tierIndex } = tier.volume;
		const landing = occupancy.isLanding(tierIndex, edge, storey, bay);
		openings.push(planOpening(course, bay, params, landing));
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
	const joined = streams.lod === 1 && course.tier.profile.length === 1 && uniformRow(openings);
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
		emitOpening(streams, course, { left, right: start, joined }, plan, meta, clear);
		detail(course, plan);
		count++;
	}
	if (start < 1) solidStrip(streams, course, [start, 1, 0, 1], meta);
	return count;
}

/** Matching windows on an extrusion share uninterrupted wall strips between their outlines. */
function uniformRow(openings: CoursePlan['openings']): boolean {
	const first = openings[0];
	if (!first || openings.length < 2) return false;
	return openings.every(
		(plan) =>
			plan?.shape === first.shape &&
			plan.fill === first.fill &&
			plan.bottom === first.bottom &&
			plan.top === first.top &&
			plan.width === first.width
	);
}

function clearCourse(course: WallCourse, params: IndustrialParams): boolean {
	if (params.glass === 'transparent') return true;
	return (
		params.glass === 'mixed' &&
		(isGround(course) || (params.zoning === 'attic-crown' && isAttic(course)))
	);
}
