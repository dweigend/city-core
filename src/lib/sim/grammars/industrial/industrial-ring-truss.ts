/** Continuous mitred truss rings that wrap consecutive exposed edges of one tier. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import { mitreOffset } from '../../envelope/ring-mitre.ts';
import { bandSlab, runJoint, type TierComponents } from './industrial-bands.ts';
import { INDUSTRIAL_DETAIL } from './industrial-detail.ts';
import type { IndustrialMembers } from './industrial-members.ts';
import { atHeight, section, UP, type WallEdge } from './industrial-sections.ts';
import type { IndustrialTone } from './industrial-surfaces.ts';
import { framePost, frameWebs, vertexSection } from './industrial-sweeps.ts';
import { TRUSS } from './industrial-warren-truss.ts';

/** Setback of a ring chord where its run stops at an unclaimed edge. */
const RUN_MARGIN = 0.3;
const TIE = [0.13, 0.13] as const;

/** Edges claimed by one truss storey, between two consecutive chord levels. */
export type RingStorey = ReadonlySet<number>;

/** A truss ring with mitred corners. Runs end at edges missing from a storey. */
export interface RingRun {
	/** Chord elevations in ascending order, with one storey between each pair. */
	readonly levels: readonly number[];
	readonly storeys: readonly RingStorey[];
	/** Chord axis in meters from the wall face. Negative values stand behind it. */
	readonly reach: number;
	/** Panels on one edge whose narrowest section is `width` meters wide. */
	readonly panels: (edge: number, width: number) => number;
	/** Whether all levels, only the lowest or none are tied back to the wall. */
	readonly ties: 'all' | 'lowest' | 'none';
	/** Deck elevation carrying the lowest chord on legs. */
	readonly deck?: number;
	readonly tone?: IndustrialTone;
}

/** One edge of a run within a storey. */
interface RingBay {
	readonly edge: number;
	readonly storey: number;
	readonly panels: number;
}

/** One connected truss ring: chords meet flush at shared corner posts. */
export function ringTruss(context: TierComponents, run: RingRun): void {
	run.levels.forEach((_, level) => {
		emitLevel(context, run, level);
	});
	run.storeys.forEach((edges, storey) => {
		for (const edge of edges) emitBay(context, run, ringBay(context, run, edge, storey));
	});
}

/** Chords and wall ties at one level, shared by the storeys below and above it. */
function emitLevel(context: TierComponents, run: RingRun, level: number): void {
	const { tier, members } = context;
	const [below, above] = [run.storeys[level - 1], run.storeys[level]];
	const edges = new Set([...(below ?? []), ...(above ?? [])]);
	const connects = (edge: number) => edges.has(edge);
	const depth = [run.reach - TRUSS.depth / 2, run.reach + TRUSS.depth / 2] as const;
	const y = run.levels[level];
	for (const edge of edges) {
		const wall = section(tier, edge, y - TRUSS.chord / 2);
		const joint = runJoint(context, wall, connects, [RUN_MARGIN, depth[1]]);
		bandSlab(members, wall, depth, TRUSS.chord, joint, run.tone ?? 'metal');
		if (run.ties === 'none') continue;
		const bay = ringBay(context, run, edge, above?.has(edge) ? level : level - 1);
		emitTies(context, run, bay, level, connects);
	}
}

/** Ties at the panel nodes of a tied level. Open ends are tied at every level, so none hangs. */
function emitTies(
	context: TierComponents,
	run: RingRun,
	bay: RingBay,
	level: number,
	connects: (edge: number) => boolean
): void {
	const { tier, members } = context;
	const wall = section(tier, bay.edge, run.levels[level]);
	const nodes = ringNodes(context, run, bay, wall, connects);
	const tied = run.ties === 'all' || level === 0;
	const corners = sharedEnds(wall, connects);
	if (corners[0] && tied) {
		const head = mitreOffset(wall.ring, bay.edge, run.reach - TRUSS.depth / 2, tier.reference);
		members.box(atHeight(wall.ring[bay.edge], wall.y), atHeight(head, wall.y), UP, TIE);
	}
	for (const [i, node] of nodes.entries()) {
		const end = i === 0 || i === nodes.length - 1;
		if (end && corners[i ? 1 : 0]) continue;
		if (end || (tied && members.lod === 0)) emitTie(members, node, wall, run.reach);
	}
}

/** Horizontal tie from the wall face to the inner face of a chord node. */
function emitTie(members: IndustrialMembers, node: Vector3, wall: WallEdge, reach: number): void {
	const at = (offset: number) => node.clone().addScaledVector(wall.outward, offset);
	members.box(at(-reach), at(-TRUSS.depth / 2), UP, TIE);
}

/** Posts, webs and deck legs of one edge between two chord levels. */
function emitBay(context: TierComponents, run: RingRun, bay: RingBay): void {
	const { tier, members } = context;
	const { edge, storey } = bay;
	const tone = run.tone ?? 'metal';
	const connects = (neighbor: number) => run.storeys[storey].has(neighbor);
	const walls = [run.levels[storey], run.levels[storey + 1]].map((y) => section(tier, edge, y));
	const [lower, upper] = walls.map((wall) => ringNodes(context, run, bay, wall, connects));
	const { outward } = walls[0];
	// A deck counts as a chord axis whose upper face is flush with the ground of the legs.
	const spans: [Vector3[], Vector3[]][] = [[lower, upper]];
	if (storey === 0 && run.deck !== undefined) {
		const foot = run.deck - TRUSS.chord / 2;
		spans.push([lower.map((node) => node.clone().setY(foot)), lower]);
	}
	const corners = sharedEnds(walls[0], connects);
	const subdivided = members.detail >= INDUSTRIAL_DETAIL.subdivision;
	for (const [bottom, top] of spans) {
		if (corners[0]) cornerPost(context, run, edge, [bottom[0].y, top[0].y]);
		for (const i of postNodes(bay.panels, corners, subdivided)) {
			framePost(members, bottom[i], top[i], outward, TRUSS, tone);
		}
	}
	if (subdivided) frameWebs(members, lower, upper, outward, TRUSS, tone);
}

/** Node indices with a post of their own: open ends, plus the inner nodes of a subdivided frame. */
function postNodes(
	panels: number,
	corners: readonly [boolean, boolean],
	subdivided: boolean
): readonly number[] {
	return Array.from({ length: panels + 1 }, (_, i) => i).filter((i) => {
		if (i === 0) return !corners[0];
		return i === panels ? !corners[1] : subdivided;
	});
}

/** Whether the start and the end of a wall continue around a mitred corner. */
function sharedEnds({ ring, edge, next }: WallEdge, connects: (edge: number) => boolean) {
	return [connects((edge + ring.length - 1) % ring.length), connects(next)] as const;
}

/** Post on a shared corner mitre between the inner faces of two chord axes. */
function cornerPost(
	{ tier, members }: TierComponents,
	run: RingRun,
	vertex: number,
	[lower, upper]: readonly [number, number]
): void {
	const { chord, post, depth } = TRUSS;
	const size = [post, run.reach - depth / 2, run.reach + depth / 2] as const;
	const ends = [lower + chord / 2, upper - chord / 2];
	members.sweep(
		ends.map((y) => vertexSection(tier, vertex, y, size)),
		run.tone ?? 'metal'
	);
}

function ringBay({ tier }: TierComponents, run: RingRun, edge: number, storey: number): RingBay {
	const levels = [run.levels[storey], run.levels[storey + 1]];
	const width = Math.min(...levels.map((y) => section(tier, edge, y).width));
	return { edge, storey, panels: Math.max(1, run.panels(edge, width)) };
}

/** Chord-axis nodes on even fractions of the edge. Connected ends sit on the corner mitre. */
function ringNodes(
	context: TierComponents,
	{ reach }: RingRun,
	{ panels }: RingBay,
	wall: WallEdge,
	connects: (edge: number) => boolean
): Vector3[] {
	const { reference } = context.tier;
	const joint = runJoint(context, wall, connects, [RUN_MARGIN, reach + TRUSS.depth / 2]);
	const at = (corner: number, neighbor: number) => {
		const setback = joint(neighbor);
		if (setback === 'mitre')
			return atHeight(mitreOffset(wall.ring, corner, reach, reference), wall.y);
		const pad = Math.min(0.45, (setback + TRUSS.post / 2) / Math.max(wall.width, 1e-6));
		return wall.point(corner === wall.edge ? pad : 1 - pad, reach);
	};
	const previous = (wall.edge + wall.ring.length - 1) % wall.ring.length;
	const ends = [at(wall.edge, previous), at(wall.next, wall.next)] as const;
	return Array.from({ length: panels + 1 }, (_, i) => {
		if (i === 0) return ends[0];
		return i === panels ? ends[1] : wall.point(i / panels, reach);
	});
}
