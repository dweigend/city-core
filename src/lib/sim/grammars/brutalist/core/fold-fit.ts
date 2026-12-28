/** Fits the bays, stations and storey courses of a fold shell to its mesh budget. */

import { hashSeed } from '../../../seeded-random.ts';
import type { FacadeLod } from '../../facade/facade-types.ts';
import type { FoldBounds, WallFrame } from './brutalist-frame.ts';
import type { MeshLimits } from './brutalist-limits.ts';
import { cornerSlope } from './brutalist-ring.ts';
import type { TierDesign } from './brutalist-tier.ts';
import type { FoldRing, FoldSite, FoldStation, FoldWall } from './fold-site.ts';
import { glazingStyle } from './glazing-seat.ts';

/** Sampling rules of one architectural system at a chosen LOD. */
export interface FoldProfile {
	readonly bays: (width: number, limit: number) => number;
	readonly stations: (
		pitch: number,
		index: number,
		count: number,
		key: string
	) => readonly FoldStation[];
	readonly depth: (station: FoldStation, wall: FoldWall, y: number) => number;
	/** Cavity occlusion at one elevation, for recesses that no pane seat shades. */
	readonly shade?: (station: FoldStation, wall: FoldWall, y: number) => number;
	/** Lean along the wall in meters at one elevation, for creases that zigzag upward. */
	readonly shear?: (station: FoldStation, wall: FoldWall, y: number) => number;
	/** Largest shear in meters for a bay span, kept clear of the corners. */
	readonly lean?: (pitch: number) => number;
	/** Turning elevations retained inside detailed courses. */
	readonly turns?: readonly number[];
	/** Whether all facets are flat, so that no course quad splits into triangles. */
	readonly planar?: boolean;
	/** Whether the wall finish runs through, without a brighter course at every giant order. */
	readonly plain?: boolean;
	/** Whether to subdivide curved jambs. */
	readonly curved?: boolean;
	/** Intermediate elevations of the far silhouette. */
	readonly coarse: readonly number[];
	readonly roof: (site: FoldSite, body: FoldRing) => void;
}

/** Pane recess and concrete web in meters that a full fold needs beside a corner. */
const PANE_WEB = 0.4;
/** Relief in meters that even a wall too short for its corners keeps. */
const MIN_REACH = 0.15;

/** Straight walls whose bay and mesh share the single chart of a drum receives. */
export const DRUM_SIDES = 4;

/** Coarsens bays and storeys together until the shell fits its budget. */
export function fitFold(
	frames: readonly WallFrame[],
	bounds: FoldBounds,
	design: TierDesign,
	lod: FacadeLod,
	seed: number,
	profileAt: (bounds: FoldBounds, detail: number) => FoldProfile
): { readonly walls: FoldWall[]; readonly profile: FoldProfile; readonly detail: number } {
	const charts = frames[0].circle ? DRUM_SIDES : 1;
	const spread = 500 / Math.max(4, frames.length);
	const heightInFloors = Math.min(24, bounds.height / bounds.floor);
	const limit = lod === 2 ? 2 : Math.max(2, Math.min(16, Math.floor(spread / heightInFloors)));
	let detail = 0;
	let profile: FoldProfile;
	let walls: FoldWall[];
	do {
		detail++;
		profile = profileAt(bounds, detail);
		const bayCap = Math.ceil((limit * charts) / detail);
		walls = frames.map((frame, i) =>
			fitWall(frame, profile, bayCap, seed, design.cut > 0 && i === 0)
		);
	} while (detail < 24 && !fitsFold(walls, profile, bounds, design, lod, detail));
	return { walls, profile, detail };
}

function fitsFold(
	walls: FoldWall[],
	profile: FoldProfile,
	bounds: FoldBounds,
	design: TierDesign,
	lod: FacadeLod,
	detail: number
): boolean {
	const edges = walls.reduce((sum, { stations }) => sum + stations.length - 1, 0);
	const budget = courseBudget(lod, design, edges, lod === 0 ? 9 : 6, lod === 2 || profile.planar);
	if (lod === 2) return (3 + profile.coarse.length) * edges <= budget;
	const { base, head, datum, floor } = bounds;
	const levels = Math.ceil((head - datum) / floor) - Math.floor((base - datum) / floor + 1e-8);
	const floors = Math.ceil(levels / storeyStep(levels, detail));
	const openings = walls
		.flatMap(({ stations }) => stations)
		.filter(({ opening }) => opening).length;
	const bands = 4 + floors * (profile.curved ? 3 : 2) + (profile.turns?.length ?? 0);
	// A pane and its returns in quads; split course quads are six vertices wide instead of four.
	const pane = profile.planar ? 8 : 4;
	return bands * edges + (floors + 1) * pane * openings <= budget;
}

/** Storeys joined into one glazed course at a coarser fit. */
export function storeyStep(levels: number, detail: number): number {
	return detail * Math.max(1, Math.ceil(levels / 24));
}

function fitWall(
	frame: WallFrame,
	rule: FoldProfile,
	cap: number,
	seed: number,
	cut: boolean
): FoldWall {
	const count = frame.party ? 0 : rule.bays(frame.width, cap);
	// A drum has no corner, so it counts one more bay beyond either end.
	const beyond = frame.circle ? 1 : 0;
	const pitch = frame.width / Math.max(1, count);
	const stations: FoldStation[] = [{ u: 0, fold: 0 }];
	for (let i = 0; i < count; i++) {
		for (const station of rule.stations(pitch, i + beyond, count + 2 * beyond, frame.key)) {
			const opening = station.opening && !(cut && i === count - 1);
			stations.push({ ...station, u: i * pitch + station.u, opening, bay: i });
		}
	}
	stations.push({ u: frame.width, fold: 0 });
	const glass = glazingStyle(pitch, hashSeed(seed, 'fold-wall', frame.key));
	const reach = cornerReach(frame, stations, rule.lean?.(pitch) ?? 0);
	return { frame, stations, pitch, glass, reach };
}

/** Largest depth of a full fold whose glazed valleys stay on their side of both corner bisectors. */
function cornerReach(
	{ start, end, width }: WallFrame,
	stations: readonly FoldStation[],
	lean: number
): number {
	const before = cornerSlope(start, false);
	const after = cornerSlope(end, false);
	const reach = stations.reduce((least, { u, fold }) => {
		if (fold <= 0) return least;
		const margin = lean + PANE_WEB * fold;
		const left = (u - margin) / (before * fold);
		const right = (width - u - margin) / (after * fold);
		return Math.min(least, before > 0 ? left : Infinity, after > 0 ? right : Infinity);
	}, Infinity);
	return Math.max(MIN_REACH, reach);
}

/** Fits equally spaced wells or creases to the wall's bay budget. */
export function foldBays({ bay }: TierDesign): FoldProfile['bays'] {
	return (width, limit) => Math.max(1, Math.min(limit, Math.round(width / bay)));
}

/** Limits the depth of a planar crease or well to thirty percent of its pitch. */
export function foldDepth(pitch: number, { depth }: TierDesign): number {
	return Math.min(depth, pitch * 0.3);
}

/** Remaining wall cell capacity after the crown, ground, roof deck and service cores. */
export function courseBudget(
	lod: FacadeLod,
	{ cores, limits: [vertices, triangles] }: { readonly cores: number; readonly limits: MeshLimits },
	edges: number,
	crown = 5,
	planar = lod === 2
): number {
	// Distant and flat-faceted courses are mostly quads, with a margin for split transitions.
	const vertexCells = (vertices - 4 * edges - 44 * cores) / (planar ? 4.25 : 6);
	const triangleCells = (triangles - 4 * edges - 22 * cores) / 2;
	return Math.floor(Math.min(vertexCells, triangleCells)) - crown * edges;
}
