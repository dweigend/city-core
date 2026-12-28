/** Builds the closed concrete shell of a step map, with one floor-owned window per open bay. */

import { hashSeed } from '../../../seeded-random.ts';
import type { FacadeLod, FacadeMesh } from '../../facade/facade-types.ts';
import { type FoldBounds, foldBounds } from './brutalist-frame.ts';
import { fitsMesh } from './brutalist-limits.ts';
import { DOWN, PLINTH, patch, WALL } from './brutalist-patch.ts';
import type { BrutalistTier, TierDesign } from './brutalist-tier.ts';
import { outline } from './brutalist-writer.ts';
import { levelCrown } from './fold-roof.ts';
import { type FoldWall, finishFold, flatStations, foldSite } from './fold-site.ts';
import { foldRing } from './fold-wall.ts';
import { glazingStyle } from './glazing-seat.ts';
import { buildPodium, joinRings } from './podium.ts';
import { stepCourses, uniformRing } from './step-chart.ts';
import { closeStepDrum, roundCrown } from './step-drum.ts';
import { partyFace, type StepSeat, type StepSite, stepFronts } from './step-fronts.ts';
import type { StepCell, StepWall } from './step-lattice.ts';
import { coarseSteps, type StepMap } from './step-map.ts';
import { stepCheeks, stepLedges } from './step-returns.ts';

/** Bays per window and storeys per merged row, a distant silhouette having no windows at all. */
interface StepDetail {
	readonly stride: number;
	readonly group: number;
	/** Most slots of a window between fins. */
	readonly slots?: number;
}

/** Details per LOD, tried in order while the mesh exceeds its budget. */
const SIMPLER: readonly (readonly StepDetail[])[] = [
	[{ stride: 1, group: 0 }],
	[1, 2, 3, 4].map((stride) => ({ stride, group: 0 })),
	[1, 2, 3, 4, 6, 8, 12].map((group) => ({ stride: 1, group }))
];
/** Details of a drum, which spare the fins first and merge storeys before they drop every window. */
const DRUM_SIMPLER: typeof SIMPLER = [
	SIMPLER[0],
	[
		{ stride: 1, group: 0 },
		{ stride: 1, group: 0, slots: 2 },
		...[1, 2, 3, 4, 6].map((stride) => ({ stride, group: 0, slots: 1 })),
		...[2, 3, 4, 6].map((group) => ({ stride: 2, group, slots: 1 })),
		...[3, 4, 6].map((stride) => ({ stride, group: 6, slots: 1 }))
	],
	[...SIMPLER[2], ...[16, 24, 40].map((group) => ({ stride: 1, group }))]
];
const CORES = [3.65, 3.05] as const;

/** A solved step map and the glazed share of its bays. */
interface StepShell {
	readonly map: StepMap;
	/** Clear width of the window in a cell as a share of its bay, at the step it is built with. */
	readonly opening: (cell: StepCell, step: number) => number;
	/** Window seat of a wall; by default shallow and square. */
	readonly seat?: (wall: StepWall) => StepSeat;
	/** Adds cast parts in front of the finished walls and returns their number of openings. */
	readonly dress?: (build: StepSite) => number;
	/** Keeps every storey for a dress that follows them, even if the mesh exceeds its budget. */
	readonly whole?: boolean;
}

/**
 * Closes the stepped body between its base storey and a level crown. The map must come from
 * `stepLattice(tier, design)` and follow its `foldBounds`.
 */
export function buildStepShell(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	shell: StepShell
): FacadeMesh {
	const simpler = (shell.map.drum ? DRUM_SIMPLER : SIMPLER)[lod];
	let mesh = assemble(tier, design, lod, shell, simpler[0]);
	for (const detail of simpler.slice(1)) {
		if (fitsMesh(mesh, design.limits) || (shell.whole && detail.group)) break;
		mesh = assemble(tier, design, lod, shell, detail);
	}
	return mesh;
}

function assemble(
	tier: BrutalistTier,
	design: TierDesign,
	lod: FacadeLod,
	shell: StepShell,
	{ stride, group, slots: most = Infinity }: StepDetail
): FacadeMesh {
	const map = detailMap(shell.map, group);
	const bounds = foldBounds(tier, design);
	const walls = map.walls.map((wall) => stepWall(wall, tier.seed));
	const cells = map.count * map.rows.length;
	const site = foldSite(tier, walls, 200 + cells * [48, 26, 6][lod], lod === 2 ? 0 : cells * 10);
	const seats = map.walls.map(shell.seat ?? plainSeat(map, design)).map((seat) => {
		return seat.slots && seat.slots > most ? { ...seat, slots: most } : seat;
	});
	const storeys = map.levels.map((y) => shell.map.levels.indexOf(y));
	const opening = (cell: StepCell) =>
		shell.opening(cell, map.rows[storeys.indexOf(cell.row)][cell.ring]);
	const courses = stepCourses(map);
	const build: StepSite = { map, opening, site, lod, courses, seats, stride, storeys };
	let openings = map.drum
		? closeStepDrum(build, map.drum, bounds, design)
		: groundStorey(build, bounds, design);
	for (const i of map.walls.keys()) openings += writeStepWall(build, i);
	if (!map.drum) closeCrown(build, bounds, design);
	openings += shell.dress?.(build) ?? 0;
	const bays = map.walls.reduce((sum, { frame, bays }) => sum + (frame.party ? 0 : bays), 0);
	// The chords of a drum count as one wall.
	const counted = map.drum ? { ...site, walls: walls.slice(0, 1) } : site;
	return finishFold(counted, bounds, bays, openings);
}

/** Merges the storeys of one detail and sets the crown of a drum clear of its last row. */
function detailMap(full: StepMap, group: number): StepMap {
	const map = group ? coarseSteps(full, group) : full;
	return map.drum ? { ...map, crown: roundCrown(map) } : map;
}

/** Grounds straight walls on their base storey and returns its number of openings. */
function groundStorey(
	{ map, site, courses, lod }: StepSite,
	bounds: FoldBounds,
	design: TierDesign
): number {
	const inset = map.foot * map.unit;
	const [foot, first] = courses;
	const top = uniformRing(map, foot, first, bounds.base);
	const { ground, openings } = buildPodium(site, bounds, design, lod, { top, inset });
	patch(site.streams.opaque, outline(ground.flat()), [], DOWN, PLINTH);
	return openings;
}

function writeStepWall(build: StepSite, i: number): number {
	if (build.map.walls[i].frame.party) return partyFace(build, i);
	stepLedges(build, i);
	stepCheeks(build, i);
	return stepFronts(build, i);
}

/** Shallow, square seats of equal depth on all walls. */
function plainSeat({ walls }: StepMap, design: TierDesign): () => StepSeat {
	const clearance = Math.min(...walls.map(({ frame }) => frame.clearance));
	const depth = Math.min(0.5, design.depth * 0.35, clearance * 0.08);
	return () => ({ depth });
}

function stepWall({ frame, bays, pitch }: StepWall, seed: number): FoldWall {
	const stations = flatStations(frame.width, bays, pitch);
	return { frame, stations, pitch, glass: glazingStyle(pitch, hashSeed(seed, 'step', frame.key)) };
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
