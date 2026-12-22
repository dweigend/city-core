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

/** Ties from the wall to the chord nodes. Open ends are tied at every level, so none hangs. */
function emitTies(
	context: TierComponents,
	run: RingRun,
	bay: RingBay,
	level: number,
	connects: (edge: number) => boolean
): void {
	const { tier, members } = context;
	const y = run.levels[level];
	const wall = section(tier, bay.edge, y);
	const feet = ringNodes(context, run, bay, wall, connects);
	const nodes = chordNodes(context, run, bay, y, connects);
	const tied = run.ties === 'all' || level === 0;
	const corners = sharedEnds(wall, connects);
	if (corners[0] && tied) {
		const { ring } = section(tier, bay.edge, outlineLevel(members, run, y, y));
		const head = mitreOffset(ring, bay.edge, run.reach - TRUSS.depth / 2, tier.reference);
		members.box(atHeight(wall.ring[bay.edge], y), atHeight(head, y), UP, TIE);
	}
	for (const [i, node] of nodes.entries()) {
		const end = i === 0 || i === nodes.length - 1;
		if (end && corners[i ? 1 : 0]) continue;
		if (!end && !(tied && members.lod === 0)) continue;
		const foot = feet[i].addScaledVector(wall.outward, -run.reach);
		members.box(foot, node.addScaledVector(wall.outward, -TRUSS.depth / 2), UP, TIE);
	}
}

/** Posts, webs and deck legs of one edge between two chord levels. */
function emitBay(context: TierComponents, run: RingRun, bay: RingBay): void {
	const { tier, members } = context;
	const { edge, storey } = bay;
	const tone = run.tone ?? 'metal';
	const connects = (neighbor: number) => run.storeys[storey].has(neighbor);
	const levels = [run.levels[storey], run.levels[storey + 1]];
	const [lower, upper] = levels.map((y) => chordNodes(context, run, bay, y, connects));
	const wall = section(tier, edge, levels[0]);
	// A deck counts as a chord axis whose upper face is flush with the ground of the legs.
	const spans: [Vector3[], Vector3[]][] = [[lower, upper]];
	if (storey === 0 && run.deck !== undefined) {
		const foot = run.deck - TRUSS.chord / 2;
		spans.push([lower.map((node) => node.clone().setY(foot)), lower]);
	}
	const corners = sharedEnds(wall, connects);
	const subdivided = members.detail >= INDUSTRIAL_DETAIL.subdivision;
	for (const [bottom, top] of spans) {
		if (corners[0]) cornerPost(context, run, edge, [bottom[0].y, top[0].y]);
		for (const i of postNodes(bay.panels, corners, subdivided)) {
			framePost(members, bottom[i], top[i], wall.outward, TRUSS, tone);
		}
	}
	if (subdivided) frameWebs(members, lower, upper, wall.outward, TRUSS, tone);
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
	axes: readonly [lower: number, upper: number]
): void {
	const { chord, post, depth } = TRUSS;
	const size = [post, run.reach - depth / 2, run.reach + depth / 2] as const;
	const ends = [axes[0] + chord / 2, axes[1] - chord / 2].map((y, i) => {
		const outline = vertexSection(tier, vertex, outlineLevel(members, run, axes[i], y), size);
		return outline.map((point) => point.setY(y));
	});
	members.sweep(ends, run.tone ?? 'metal');
}

/**
 * Wall elevation that outlines a member at height `y` on the chord axis `axis`. Chords keep the
 * outline of their lower face. A frame without webs follows them, so its posts and ties meet the
 * chords on sloped walls as well.
 */
function outlineLevel(members: IndustrialMembers, run: RingRun, axis: number, y: number): number {
	if (members.detail >= INDUSTRIAL_DETAIL.subdivision) return y;
	return Math.max(axis, run.levels[0]) - TRUSS.chord / 2;
}

function ringBay({ tier }: TierComponents, run: RingRun, edge: number, storey: number): RingBay {
	const levels = [run.levels[storey], run.levels[storey + 1]];
	const width = Math.min(...levels.map((y) => section(tier, edge, y).width));
	return { edge, storey, panels: Math.max(1, run.panels(edge, width)) };
}

/** Nodes of one edge on the chord axis at `y`. */
function chordNodes(
	context: TierComponents,
	run: RingRun,
	bay: RingBay,
	y: number,
	connects: (edge: number) => boolean
): Vector3[] {
	const wall = section(context.tier, bay.edge, outlineLevel(context.members, run, y, y));
	return ringNodes(context, run, bay, wall, connects).map((node) => node.setY(y));
}

/** Points at `reach` on even fractions of the edge. Connected ends sit on the corner mitre. */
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
