/** Builds the closed concrete shell of a step map, with one floor-owned window per open bay. */

import { hashSeed } from '../../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import { type FoldBounds, foldBounds } from '../brutalist-frame.ts';
import { DOWN, PLINTH, patch, ROOF, UP, WALL } from '../brutalist-patch.ts';
import type { BrutalistTier, TierDesign } from '../brutalist-tier.ts';
import type { SurfacePoint } from '../brutalist-writer.ts';
import { finishFold, foldSite, levelCrown } from '../fold-roof.ts';
import { type FoldWall, foldRing } from '../fold-wall.ts';
import { glazingStyle } from '../monolith-reveal.ts';
import { outline } from '../monolith-walls.ts';
import { buildPodium, joinRings } from './podium.ts';
import { partyEdge, stepCourses, stepPoint, stepsAlong, uniformRing } from './step-chart.ts';
import { type StepSeat, type StepSite, stepFronts } from './step-fronts.ts';
import type { StepWall } from './step-lattice.ts';
import { coarseSteps, type StepMap } from './step-map.ts';

/** Bays per window and storeys per merged row, a distant silhouette having no windows at all. */
interface StepDetail {
	readonly stride: number;
	readonly group: number;
}

/** Details per LOD, tried in order while the mesh exceeds its budget. */
const SIMPLER: readonly (readonly StepDetail[])[] = [
	[{ stride: 1, group: 0 }],
	[1, 2, 3, 4].map((stride) => ({ stride, group: 0 })),
	[1, 2, 3, 4, 6, 8, 12].map((group) => ({ stride: 1, group }))
];
/** Cavity occlusion below an overhang and beside a recessed bay. */
const SOFFIT_AO = 0.24;
const CHEEK_AO = 0.1;
const CORES = [3.65, 3.05] as const;

/** A solved step map and the glazed share of its bays. */
export interface StepShell extends Pick<StepSite, 'map' | 'opening'> {
	/** Window seat of a wall; by default shallow and square. */
	readonly seat?: (wall: StepWall) => StepSeat;
}

/**
 * Closes the stepped body between its base storey and a level crown. The map must come from
 * `wallFrames(tier)` and `foldBounds(tier, design)`.
 */
export function buildStepShell(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	shell: StepShell
): FacadeMesh {
	const [vertices, triangles] = design.limits;
	const fits = ({ stats }: FacadeMesh) =>
		stats.vertices <= vertices && stats.triangles <= triangles;
	const simpler = SIMPLER[lod];
	let mesh = assemble(tier, design, lod, shell, simpler[0]);
	for (const detail of simpler.slice(1)) {
		if (fits(mesh)) break;
		mesh = assemble(tier, design, lod, shell, detail);
	}
	return mesh;
}

function assemble(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	shell: StepShell,
	{ stride, group }: StepDetail
): FacadeMesh {
	const map = group ? coarseSteps(shell.map, group) : shell.map;
	const bounds = foldBounds(tier, design);
	const walls = map.walls.map((wall) => stepWall(wall, tier.seed));
	const cells = map.count * map.rows.length;
	const site = foldSite(tier, walls, 200 + cells * [48, 26, 6][lod], lod === 2 ? 0 : cells * 10);
	const seats = map.walls.map(shell.seat ?? plainSeat(map, design));
	const storeys = map.levels.map((y) => shell.map.levels.indexOf(y));
	const { opening } = shell;
	const courses = stepCourses(map);
	const build: StepSite = { map, opening, site, lod, courses, seats, stride, storeys };
	const inset = map.foot * map.unit;
	const [foot, first] = build.courses;
	const top = uniformRing(map, foot, first, bounds.base);
	const { ground, openings } = buildPodium(site, bounds, design, lod, { top, inset });
	patch(site.streams.opaque, outline(ground.flat()), [], DOWN, PLINTH);
	const windows = map.walls.map((wall, i) => {
		if (wall.frame.party) return partyFace(build, i);
		ledges(build, i);
		cheeks(build, i);
		return stepFronts(build, i);
	});
	closeCrown(build, bounds, design);
	const bays = map.walls.reduce((sum, { frame, bays }) => sum + (frame.party ? 0 : bays), 0);
	return finishFold(
		site,
		bounds,
		bays,
		windows.reduce((sum, count) => sum + count, openings)
	);
}

/** Shallow, square seats of equal depth on all walls. */
function plainSeat({ walls }: StepMap, design: TierDesign): () => StepSeat {
	const clearance = Math.min(...walls.map(({ frame }) => frame.clearance));
	const depth = Math.min(0.5, design.depth * 0.35, clearance * 0.08);
	return () => ({ depth });
}

function stepWall({ frame, bays, pitch }: StepWall, seed: number): FoldWall {
	const stations = Array.from({ length: bays + 1 }, (_, i) => ({
		u: i === bays ? frame.width : i * pitch,
		fold: 0
	}));
	return { frame, stations, pitch, glass: glazingStyle(pitch, hashSeed(seed, 'step', frame.key)) };
}

/** Closes every storey line where two rows differ: terraces face up, soffits down. */
function ledges(build: StepSite, index: number): void {
	const { bays } = build.map.walls[index];
	for (const line of build.map.levels.keys()) {
		for (let bay = 0; bay < bays; bay++) ledge(build, index, bay, line);
	}
}

function ledge({ map, site, courses }: StepSite, index: number, bay: number, line: number): void {
	const ring = map.walls[index].first + bay;
	const low = courses[line][ring];
	const high = courses[line + 1][ring];
	if (low === high) return;
	const terrace = high > low;
	const ao = terrace ? 0 : SOFFIT_AO;
	const side = (station: number, from: number, to: number) =>
		stepsAlong(map, courses, index, station, line, from, to).map((step) =>
			stepPoint(map, index, station, step, map.levels[line], ao)
		);
	const outer = [...side(bay, high, low), ...side(bay + 1, low, high)];
	patch(site.streams.opaque, outer, [], terrace ? UP : DOWN, terrace ? ROOF : WALL);
}

/** Closes both sides of every recessed bay. */
function cheeks(build: StepSite, index: number): void {
	const { bays } = build.map.walls[index];
	for (const row of build.map.rows.keys()) {
		for (let station = 1; station < bays; station++) cheek(build, index, station, row);
	}
}

function cheek(
	{ map, site, courses }: StepSite,
	index: number,
	station: number,
	row: number
): void {
	const { first, frame } = map.walls[index];
	const left = map.rows[row][first + station - 1];
	const right = map.rows[row][first + station];
	if (left === right) return;
	const edge = (line: number, from: number, to: number): SurfacePoint[] =>
		stepsAlong(map, courses, index, station, line, from, to).map((step) => {
			const point = stepPoint(map, index, station, step, map.levels[line], CHEEK_AO);
			// Depth runs along a cheek, so the finish keeps its metric scale.
			return { ...point, u: point.u + step * map.unit };
		});
	const normal = frame.along.clone().multiplyScalar(Math.sign(right - left));
	const outer = [...edge(row, left, right), ...edge(row + 1, right, left)];
	patch(site.streams.opaque, outer, [], normal, WALL);
}

/** Fills a party wall in one plane; its outline follows the steps of both neighbors. */
function partyFace({ map, site, courses }: StepSite, index: number): number {
	const { frame } = map.walls[index];
	const last = map.rows.length;
	const edges = map.rows.map((steps, row) => {
		const bottom = partyEdge(map, index, steps, row ? steps : courses[0], map.levels[row]);
		const top = row + 1 === last ? courses[last + 1] : steps;
		return { bottom, top: partyEdge(map, index, steps, top, map.levels[row + 1]) };
	});
	const right = edges.flatMap(({ bottom, top }, row) => [
		...(row ? bottom.slice(-1) : bottom),
		...(row + 1 === last ? top.toReversed() : top.slice(-1))
	]);
	const left = edges.flatMap(({ bottom, top }, row) => [
		...(row ? bottom.slice(0, 1) : []),
		...(row + 1 === last ? [] : top.slice(0, 1))
	]);
	const outer = outline([...right, ...left.toReversed()]);
	patch(site.streams.opaque, outer, [], frame.normal, WALL);
	return 0;
}

/** Joins the uniform crown ring to a parapet, or to a level cap below another tier. */
function closeCrown(
	{ map, site, courses }: StepSite,
	bounds: FoldBounds,
	{ cores, covered }: TierDesign
): void {
	const { head, height } = bounds;
	const inset = (map.crown * map.unit) / site.scale;
	const last = courses.length - 1;
	const ring = uniformRing(map, courses[last], courses[last - 1], head);
	const belt = foldRing(site, { y: head + (height - head) * 0.1, inset });
	joinRings(site, ring, belt, WALL);
	levelCrown(site, belt, bounds, inset, CORES.slice(0, cores), covered);
}
